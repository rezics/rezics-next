-- migrate:up
-- The source stage remains the only reservation and owns expiry and erasure.
CREATE TABLE public.auth_signup_passkey (
  registration_id text PRIMARY KEY REFERENCES public.auth_registration_stage(registration_id) ON DELETE CASCADE,
  email_hash text NOT NULL,
  challenge text NOT NULL,
  expires_at timestamptz NOT NULL,
  cancelled boolean NOT NULL DEFAULT false,
  consumed boolean NOT NULL DEFAULT false,
  CHECK (NOT (consumed AND cancelled))
);

ALTER TABLE public.auth_provisioning_receipt DROP CONSTRAINT auth_provisioning_evidence_complete;
ALTER TABLE public.auth_provisioning_receipt ADD CONSTRAINT auth_provisioning_evidence_complete CHECK (
  (registration_id IS NULL AND reservation_id IS NULL AND authn_epoch IS NULL AND expires_at IS NULL
   AND owner_id IS NULL AND credential_id IS NULL AND provisioning_kind IS NULL)
  OR (registration_id IS NOT NULL AND reservation_id IS NOT NULL AND authn_epoch BETWEEN 1 AND 9007199254740991
   AND authn_epoch IS NOT NULL AND expires_at IS NOT NULL AND owner_id IS NOT NULL AND owner_id=account_id
   AND credential_id IS NOT NULL AND provisioning_kind IS NOT NULL
   AND provisioning_kind IN ('password','credentialless','passkey'))
);

CREATE TABLE public.auth_recovery_kit (
  account_id text PRIMARY KEY REFERENCES public."user"(id) ON DELETE CASCADE,
  key_hash text NOT NULL CHECK (key_hash ~ '^[a-f0-9]{64}$')
);

CREATE TABLE public.auth_recovery_mail (
  account_id text PRIMARY KEY REFERENCES public."user"(id) ON DELETE CASCADE,
  proof_hash text NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX auth_recovery_mail_expiry ON public.auth_recovery_mail(expires_at,account_id);

-- One open attempt per owner. Initiating an attempt has no effect on sign-in authority.
CREATE TABLE public.auth_recovery_hold (
  account_id text PRIMARY KEY REFERENCES public."user"(id) ON DELETE CASCADE,
  attempt_id uuid NOT NULL,
  authn_epoch integer NOT NULL,
  generation bigint NOT NULL,
  level text NOT NULL CHECK (level IN ('enhanced','advanced')),
  key_hash text NOT NULL,
  email_hash text NOT NULL,
  proof_hash text,
  challenge text NOT NULL,
  challenge_until timestamptz NOT NULL,
  ready_at timestamptz,
  expires_at timestamptz NOT NULL,
  notice_at timestamptz,
  proof_reference text,
  effect jsonb,
  CHECK ((proof_reference IS NULL) = (effect IS NULL))
);
CREATE INDEX auth_recovery_hold_expiry ON public.auth_recovery_hold(expires_at,account_id);
CREATE INDEX auth_recovery_hold_pending ON public.auth_recovery_hold(challenge_until,account_id) WHERE proof_reference IS NOT NULL;
CREATE TRIGGER auth_recovery_kit_admission BEFORE INSERT OR UPDATE ON public.auth_recovery_kit
FOR EACH ROW EXECUTE FUNCTION public.auth_authenticator_owner_admission();
CREATE TRIGGER auth_recovery_mail_admission BEFORE INSERT OR UPDATE ON public.auth_recovery_mail
FOR EACH ROW EXECUTE FUNCTION public.auth_authenticator_owner_admission();
CREATE TRIGGER auth_recovery_hold_admission BEFORE INSERT OR UPDATE ON public.auth_recovery_hold
FOR EACH ROW EXECUTE FUNCTION public.auth_authenticator_owner_admission();

-- migrate:down
-- Forward only. Dropping a recovery key or hold would revoke the owner's recovery path.
