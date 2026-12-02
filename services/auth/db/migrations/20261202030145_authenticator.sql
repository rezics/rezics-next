-- migrate:up
CREATE TABLE public.auth_authenticator (
  account_id text PRIMARY KEY REFERENCES public."user"(id) ON DELETE CASCADE,
  factor_id uuid NOT NULL,
  secret_ciphertext bytea NOT NULL CHECK (octet_length(secret_ciphertext)=48),
  last_counter bigint NOT NULL CHECK (last_counter>=0),
  backup_hashes bytea[] NOT NULL CHECK (cardinality(backup_hashes)<=10)
);

-- One pending enrollment per owner. It is usable only by the exact live
-- session at its original Access floor and against the reviewed factor.
CREATE TABLE public.auth_authenticator_enrollment (
  account_id text PRIMARY KEY REFERENCES public."user"(id) ON DELETE CASCADE,
  enrollment_id uuid NOT NULL,
  session_id text NOT NULL REFERENCES public.session(id) ON DELETE CASCADE,
  authn_epoch integer NOT NULL CHECK (authn_epoch>=0),
  expected_factor_id uuid,
  secret_ciphertext bytea NOT NULL CHECK (octet_length(secret_ciphertext)=48),
  expires_at timestamptz NOT NULL
);
CREATE INDEX auth_authenticator_enrollment_session ON public.auth_authenticator_enrollment (session_id);
CREATE INDEX auth_authenticator_enrollment_expiry ON public.auth_authenticator_enrollment (expires_at,account_id);

CREATE TABLE public.auth_authenticator_challenge (
  challenge_hash bytea PRIMARY KEY CHECK (octet_length(challenge_hash)=32),
  account_id text NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
  factor_id uuid NOT NULL,
  authn_epoch integer NOT NULL CHECK (authn_epoch>=0),
  client_id text NOT NULL REFERENCES public.auth_client(client_id) ON DELETE CASCADE,
  scopes text[] NOT NULL,
  primary_method text NOT NULL CHECK (primary_method IN ('pwd','pop')),
  browser_hash bytea NOT NULL CHECK (octet_length(browser_hash)=32),
  expires_at timestamptz NOT NULL
);
CREATE INDEX auth_authenticator_challenge_account ON public.auth_authenticator_challenge (account_id);
CREATE INDEX auth_authenticator_challenge_client ON public.auth_authenticator_challenge (client_id);
CREATE INDEX auth_authenticator_challenge_expiry ON public.auth_authenticator_challenge (expires_at,challenge_hash);

CREATE FUNCTION public.auth_authenticator_owner_admission() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME='auth_authenticator_challenge' THEN
    PERFORM auth_erasure_admit_client(NEW.client_id);
  END IF;
  PERFORM auth_erasure_admit(NEW.account_id);
  RETURN NEW;
END $$;

CREATE TRIGGER auth_authenticator_owner_admission BEFORE INSERT OR UPDATE ON public.auth_authenticator
FOR EACH ROW EXECUTE FUNCTION public.auth_authenticator_owner_admission();
CREATE TRIGGER auth_authenticator_enrollment_admission BEFORE INSERT OR UPDATE ON public.auth_authenticator_enrollment
FOR EACH ROW EXECUTE FUNCTION public.auth_authenticator_owner_admission();
CREATE TRIGGER auth_authenticator_challenge_admission BEFORE INSERT OR UPDATE ON public.auth_authenticator_challenge
FOR EACH ROW EXECUTE FUNCTION public.auth_authenticator_owner_admission();

-- migrate:down
-- Forward only: losing enabled factors would remove their sign-in requirement.
