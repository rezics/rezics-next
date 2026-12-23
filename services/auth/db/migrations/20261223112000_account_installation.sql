-- migrate:up
-- Absence is Standard. Never infer permission to bootstrap from an empty installation list.
CREATE TABLE public.auth_device_policy (
  account_id text PRIMARY KEY REFERENCES public."user"(id) ON DELETE CASCADE,
  level text NOT NULL CHECK(level IN ('enhanced','advanced')),
  generation bigint NOT NULL DEFAULT 1 CHECK(generation > 0)
);

CREATE TABLE public.auth_installation (
  id text NOT NULL,
  account_id text NOT NULL REFERENCES public.auth_device_policy(account_id) ON DELETE CASCADE,
  public_key text NOT NULL,
  approval_id text UNIQUE,
  approval_binding text UNIQUE CHECK(approval_binding<>id),
  approval_public_key text,
  approval_counter bigint,
  label text NOT NULL,
  enrolled_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  PRIMARY KEY (id),
  CHECK ((approval_id IS NULL) = (approval_binding IS NULL) AND (approval_id IS NULL) = (approval_public_key IS NULL)
         AND (approval_id IS NULL) = (approval_counter IS NULL))
);
CREATE INDEX auth_passkey_material ON public.passkey USING hash ("publicKey");
CREATE INDEX auth_approval_material ON public.auth_installation USING hash (approval_public_key);
CREATE INDEX auth_installation_owner ON public.auth_installation(account_id);

-- A temporary installation is never added to the enrollment table.
CREATE TABLE public.auth_installation_session (
  session_id text PRIMARY KEY REFERENCES public.session(id) ON DELETE CASCADE,
  installation_id text NOT NULL,
  vault_handoff uuid UNIQUE,
  vault_deadline timestamptz,
  CHECK ((vault_handoff IS NULL) = (vault_deadline IS NULL)),
  CHECK (NOT temporary OR vault_handoff IS NULL),
  temporary boolean NOT NULL
);
CREATE INDEX auth_installation_sessions ON public.auth_installation_session(installation_id);

-- The provider cannot slide the absolute expiry of a shared-computer sign-in.
CREATE FUNCTION public.auth_cap_temporary_session() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."expiresAt">OLD."expiresAt" AND EXISTS (
    SELECT 1 FROM auth_installation_session WHERE session_id=OLD.id AND temporary
  ) THEN
    NEW."expiresAt":=OLD."expiresAt";
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER auth_cap_temporary_session BEFORE UPDATE OF "expiresAt" ON public.session
FOR EACH ROW EXECUTE FUNCTION public.auth_cap_temporary_session();

-- Deployment trust anchors for reviewed, external, non-exportable UV models.
-- No user or relying-party request can add a model or assert provenance.
CREATE TABLE public.auth_security_key_trust (
  aaguid uuid NOT NULL,
  certificate_sha256 text NOT NULL CHECK(certificate_sha256 ~ '^[0-9a-f]{64}$'),
  PRIMARY KEY(aaguid,certificate_sha256)
);
CREATE TABLE public.auth_security_key (
  account_id text NOT NULL REFERENCES public.auth_device_policy(account_id) ON DELETE CASCADE,
  role text NOT NULL CHECK(role IN ('primary','spare')),
  credential_id text NOT NULL UNIQUE,
  public_key text NOT NULL UNIQUE,
  counter bigint NOT NULL,
  aaguid uuid NOT NULL,
  certificate_sha256 text NOT NULL,
  PRIMARY KEY(account_id,role),
  UNIQUE(account_id,aaguid)
);

-- The client secret is held by the initiating browser, the unrelated review ID is safe to scan.
CREATE TABLE public.auth_device_challenge (
  challenge_hash text PRIMARY KEY,
  review_id uuid NOT NULL UNIQUE,
  issuer text NOT NULL,
  account_id text NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
  client_id text NOT NULL REFERENCES public.auth_client(client_id) ON DELETE CASCADE,
  scopes text[] NOT NULL,
  authn_epoch integer NOT NULL,
  generation bigint NOT NULL,
  previous_session text REFERENCES public.session(id) ON DELETE CASCADE,
  action text NOT NULL,
  digest text NOT NULL,
  label text NOT NULL,
  target jsonb,
  approved_by text,
  vault_handoff uuid UNIQUE,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  expires_at timestamptz NOT NULL DEFAULT statement_timestamp() + interval '5 minutes'
);
CREATE INDEX auth_device_challenge_session ON public.auth_device_challenge(previous_session);
CREATE INDEX auth_device_challenge_owner ON public.auth_device_challenge(account_id);
CREATE INDEX auth_device_challenge_client ON public.auth_device_challenge(client_id);
CREATE INDEX auth_device_challenge_expiry ON public.auth_device_challenge(expires_at,challenge_hash);

CREATE TRIGGER auth_device_policy_admit BEFORE INSERT OR UPDATE ON public.auth_device_policy
FOR EACH ROW EXECUTE FUNCTION public.auth_authenticator_owner_admission();
CREATE TRIGGER auth_installation_admit BEFORE INSERT OR UPDATE ON public.auth_installation
FOR EACH ROW EXECUTE FUNCTION public.auth_authenticator_owner_admission();
CREATE TRIGGER auth_security_key_admit BEFORE INSERT OR UPDATE ON public.auth_security_key
FOR EACH ROW EXECUTE FUNCTION public.auth_authenticator_owner_admission();
CREATE TRIGGER auth_device_challenge_admit BEFORE INSERT OR UPDATE ON public.auth_device_challenge
FOR EACH ROW EXECUTE FUNCTION public.auth_authenticator_owner_admission();

-- migrate:down
-- Forward only. Removing enforcement would relax active accounts.
