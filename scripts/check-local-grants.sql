-- Assertion only, run after a fresh migration replay in the local stack.
DO $test$
DECLARE
  routine record;
BEGIN
  FOR routine IN
    SELECT p.oid, p.proname, p.prorettype = 'trigger'::regtype AS trigger_only
    FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.prosecdef
  LOOP
    IF has_function_privilege('anon', routine.oid, 'EXECUTE') IS DISTINCT FROM
       (routine.proname IN ('get_public_workspace_config','email_domain_has_workspace',
         'get_panelist_kit_by_token','get_panelist_kit_by_manual_code','report_panelist_kit_issue','is_admin')) THEN
      RAISE EXCEPTION 'Unexpected anonymous privilege on %', routine.proname;
    END IF;
    IF (routine.trigger_only OR routine.proname IN
        ('provision_organization','generate_panelist_kit_manual_code','panelist_kit_token_hash'))
       AND has_function_privilege('authenticated', routine.oid, 'EXECUTE') THEN
      RAISE EXCEPTION 'Unexpected signed-in privilege on %', routine.proname;
    END IF;
  END LOOP;
END
$test$;
