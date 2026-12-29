-- New Food Innovation only. Do not change existing members, other tenants,
-- administrator requests, or panelists invited directly by an administrator.
ALTER TABLE public.profiles DROP CONSTRAINT profiles_status_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_status_check CHECK (
  status IN ('active', 'inactive', 'archived') OR (role = 'panelist' AND status = 'pending')
);

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  metadata_org uuid := NULLIF(NEW.raw_user_meta_data->>'org_id', '')::uuid;
  resolved_org uuid := metadata_org;
  resolved_role text := 'panelist';
  resolved_name text := COALESCE(
    NULLIF(NEW.raw_user_meta_data->>'name', ''),
    NULLIF(NEW.raw_user_meta_data->>'full_name', ''),
    split_part(NEW.email, '@', 1)
  );
BEGIN
  -- A public application always targets NFI, even with a company email.
  -- A box signup also supplies an org_id. Only Auth can set invited_at.
  IF NEW.raw_user_meta_data->>'account_type' = 'panelist_application' THEN
    SELECT id INTO resolved_org FROM public.organizations
    WHERE slug = 'nfi' AND status = 'active';
    IF resolved_org IS NULL THEN
      RAISE EXCEPTION 'Panel registration is unavailable';
    END IF;
  END IF;

  IF NEW.invited_at IS NULL AND EXISTS (
    SELECT 1 FROM public.organizations WHERE id = resolved_org AND slug = 'nfi'
  ) THEN
    INSERT INTO public.profiles (id, email, name, role, status, org_id)
      VALUES (NEW.id, NEW.email, resolved_name, 'panelist', 'pending', resolved_org);
    RETURN NEW;
  END IF;

  IF resolved_org IS NULL AND NEW.email IS NOT NULL THEN
    resolved_org := public.org_id_for_email(NEW.email);
    IF resolved_org IS NOT NULL THEN
      resolved_role := 'pending_admin';
    END IF;
  END IF;

  INSERT INTO public.profiles (id, email, name, role, org_id)
  VALUES (NEW.id, NEW.email, resolved_name, resolved_role, resolved_org)
  ON CONFLICT (id) DO UPDATE SET
    email = COALESCE(public.profiles.email, EXCLUDED.email);

  IF resolved_role = 'pending_admin' AND resolved_org IS NOT NULL THEN
    INSERT INTO public.admin_access_requests (
      org_id, requester_id, requester_email, requester_name, status
    )
    VALUES (resolved_org, NEW.id, NEW.email, COALESCE(resolved_name, ''), 'pending')
    ON CONFLICT (requester_id) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

-- A pending applicant can see the status of their own application, without
-- having a workspace for RLS or receiving tenant claims for research access.
CREATE OR REPLACE FUNCTION public.current_org_id()
RETURNS uuid LANGUAGE sql SECURITY DEFINER STABLE SET search_path = ''
AS $$
  SELECT org_id FROM public.profiles WHERE id = auth.uid() AND status <> 'pending'
$$;

ALTER POLICY org_isolation ON public.profiles
  USING (org_id = public.current_org_id() OR (id = auth.uid() AND status = 'pending'))
  WITH CHECK (org_id = public.current_org_id());

-- Enforce the same rule even for updates from security-definer routines.
CREATE OR REPLACE FUNCTION private.guard_panelist_application()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  -- Auth may mark a direct invitation in a second write during creation.
  -- Only accept the server-owned timestamp, never client invitation metadata.
  IF NEW.status = 'active' AND NEW.role = 'panelist'
    AND NEW.id = OLD.id AND NEW.org_id = OLD.org_id
    AND EXISTS (SELECT 1 FROM auth.users u WHERE u.id = OLD.id AND u.invited_at IS NOT NULL) THEN
    RETURN NEW;
  END IF;
  IF public.is_admin() IS NOT TRUE
    OR public.current_org_id() IS DISTINCT FROM OLD.org_id
    OR NEW.org_id IS DISTINCT FROM OLD.org_id OR NEW.id IS DISTINCT FROM OLD.id
    OR NEW.role <> 'panelist' OR NEW.status NOT IN ('active', 'archived') THEN
    RAISE EXCEPTION 'Panelist applications require a workspace administrator decision'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.guard_panelist_application() FROM PUBLIC;

CREATE TRIGGER trg_guard_panelist_application BEFORE UPDATE ON public.profiles
FOR EACH ROW WHEN (OLD.status = 'pending')
EXECUTE FUNCTION private.guard_panelist_application();

-- Supabase sets invited_at after inserting the Auth user. A genuine
-- administrator invitation already represents approval of that application.
CREATE OR REPLACE FUNCTION private.activate_invited_panelist()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  UPDATE public.profiles SET status = 'active'
  WHERE id = NEW.id AND role = 'panelist' AND status = 'pending'
    AND org_id = (SELECT id FROM public.organizations WHERE slug = 'nfi');
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.activate_invited_panelist() FROM PUBLIC;

CREATE TRIGGER trg_activate_invited_panelist AFTER UPDATE OF invited_at ON auth.users
FOR EACH ROW WHEN (OLD.invited_at IS NULL AND NEW.invited_at IS NOT NULL)
EXECUTE FUNCTION private.activate_invited_panelist();

CREATE OR REPLACE FUNCTION public.custom_access_token_hook(event jsonb)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $$
DECLARE
  claims jsonb;
  caller_id uuid;
  caller_org_slug text;
  caller_role text;
  rag_role text;
BEGIN
  claims := event->'claims';
  caller_id := (event->>'user_id')::uuid;

  SELECT o.slug, p.role
    INTO caller_org_slug, caller_role
  FROM public.profiles p
  JOIN public.organizations o ON o.id = p.org_id
  WHERE p.id = caller_id AND p.status = 'active';

  -- No profile yet, no org assigned, or any lookup surprise: return the
  -- event exactly as Supabase built it. A missing tenant_id/roles claim is
  -- recoverable; a raised exception here blocks every login project-wide.
  IF caller_org_slug IS NULL THEN
    RETURN event;
  END IF;

  -- Simple 2-tier mapping (see project notes): dashboard admins get full
  -- RAG access, everyone else is read-only. Revisit if a real "researcher"
  -- tier is ever needed independent of dashboard admin status.
  rag_role := CASE WHEN caller_role = 'admin' THEN 'admin' ELSE 'viewer' END;

  claims := jsonb_set(claims, '{tenant_id}', to_jsonb(caller_org_slug));
  claims := jsonb_set(claims, '{roles}', to_jsonb(rag_role));

  RETURN jsonb_set(event, '{claims}', claims);
EXCEPTION WHEN OTHERS THEN
  RETURN event;
END;
$$;
