-- migrate:up
-- Connect claims are not API scopes. No profile, address or session copy lives here.
ALTER TABLE public.auth_client ADD COLUMN developer_claims text[] DEFAULT '{}'::text[] NOT NULL;
ALTER TABLE public.auth_consent
  ADD COLUMN connect_shared text[] DEFAULT '{}'::text[] NOT NULL,
  ADD COLUMN connect_until timestamp with time zone,
  ADD COLUMN connect_approval uuid,
  ADD COLUMN connect_revision uuid;
CREATE INDEX auth_consent_connect_window ON public.auth_consent (account_id, connect_until, client_id)
  WHERE connect_until IS NOT NULL;

-- migrate:down
DROP INDEX public.auth_consent_connect_window;
ALTER TABLE public.auth_consent DROP COLUMN connect_revision, DROP COLUMN connect_approval,
  DROP COLUMN connect_until, DROP COLUMN connect_shared;
ALTER TABLE public.auth_client DROP COLUMN developer_claims;
