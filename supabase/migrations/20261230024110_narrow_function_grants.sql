-- Limit direct execution without changing ownership or trigger bindings.
-- Public kit resolution, problem reporting, workspace discovery and the
-- existing policy helper are required before a session is established.
DO $privileges$
DECLARE
  routine record;
BEGIN
  FOR routine IN
    SELECT p.oid::regprocedure AS signature, p.proname,
           p.prorettype = 'trigger'::regtype AS trigger_only
    FROM pg_catalog.pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.prosecdef AND p.prokind = 'f'
      AND p.proname NOT IN (
        'get_public_workspace_config', 'email_domain_has_workspace',
        'get_panelist_kit_by_token', 'get_panelist_kit_by_manual_code',
        'report_panelist_kit_issue', 'is_admin'
      )
  LOOP
    -- Preserve existing signed-in privileges, including those inherited
    -- through PUBLIC on older installations. Never grant a new caller.
    IF NOT routine.trigger_only
       AND routine.proname NOT IN ('provision_organization', 'generate_panelist_kit_manual_code', 'panelist_kit_token_hash')
       AND has_function_privilege('authenticated', routine.signature, 'EXECUTE') THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', routine.signature);
    ELSE
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM authenticated', routine.signature);
    END IF;
    IF has_function_privilege('service_role', routine.signature, 'EXECUTE') THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', routine.signature);
    END IF;
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon', routine.signature);
  END LOOP;
END
$privileges$;
