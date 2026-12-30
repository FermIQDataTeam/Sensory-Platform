-- Use the Data API gate for enrolled administrators, including direct RPC
-- requests. Auth endpoints stay available so they can finish sign-in.
DO $guard$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_db_role_setting s, unnest(s.setconfig) c
    WHERE s.setrole IN (0,'authenticator'::regrole) AND c LIKE 'pgrst.db_pre_request=%'
  ) THEN
    RAISE EXCEPTION 'Review existing Data API hook before installing admin assurance check';
  END IF;
END
$guard$;

CREATE SCHEMA api_guards;
REVOKE ALL ON SCHEMA api_guards FROM PUBLIC;
CREATE FUNCTION api_guards.enforce_admin_assurance()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
BEGIN
  IF auth.role() = 'authenticated' AND (auth.jwt()->>'aal') IS DISTINCT FROM 'aal2'
     AND EXISTS (
       SELECT 1 FROM auth.mfa_factors f
       JOIN public.profiles p ON p.id = f.user_id
       WHERE f.user_id = auth.uid() AND f.status = 'verified'
         AND f.factor_type = 'totp' AND p.role = 'admin'
     ) THEN
    RAISE insufficient_privilege USING MESSAGE = 'Authenticator verification required';
  END IF;
END
$function$;
REVOKE ALL ON FUNCTION api_guards.enforce_admin_assurance() FROM PUBLIC;
GRANT USAGE ON SCHEMA api_guards TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION api_guards.enforce_admin_assurance() TO anon, authenticated, service_role;
ALTER ROLE authenticator SET pgrst.db_pre_request = 'api_guards.enforce_admin_assurance';
NOTIFY pgrst, 'reload config';
