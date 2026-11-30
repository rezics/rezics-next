-- migrate:up
CREATE TABLE public.auth_email_change (
  account_id text PRIMARY KEY REFERENCES public."user"(id) ON DELETE CASCADE,
  operation_id uuid NOT NULL UNIQUE,
  from_epoch integer NOT NULL CHECK (from_epoch >= 0),
  claim_digest text NOT NULL CHECK (claim_digest ~ '^[0-9a-f]{64}$'),
  current_email text CHECK (length(current_email) BETWEEN 1 AND 254),
  new_email text CHECK (length(new_email) BETWEEN 1 AND 254 AND new_email=lower(new_email)),
  from_verified boolean NOT NULL,
  current_confirmed boolean NOT NULL,
  new_confirmed boolean NOT NULL,
  current_token_hash bytea CHECK (octet_length(current_token_hash)=32),
  new_token_hash bytea CHECK (octet_length(new_token_hash)=32),
  expires_at timestamp with time zone NOT NULL,
  state text NOT NULL CHECK (state IN ('pending','applying','applied','complete','released')),
  source_session_id text CHECK (octet_length(source_session_id) BETWEEN 1 AND 1024),
  source_client_id text CHECK (length(source_client_id) BETWEEN 1 AND 1024),
  source_scopes text[] CHECK (cardinality(source_scopes) BETWEEN 1 AND 1000
    AND array_position(source_scopes,NULL) IS NULL AND 'account:manage'=ANY(source_scopes)),
  bound_claim_digest text CHECK (bound_claim_digest ~ '^[0-9a-f]{64}$'),
  admission_expires_at timestamp with time zone CHECK (admission_expires_at<=expires_at),
  applied_epoch integer,
  receipt_id text CHECK (octet_length(receipt_id) BETWEEN 1 AND 1024),
  notice_status text CHECK (notice_status IN ('pending','delivered')),
  CONSTRAINT auth_email_change_payload CHECK ((
    CASE WHEN state='released' OR (state='complete' AND notice_status='delivered')
      THEN current_email IS NULL AND new_email IS NULL AND current_token_hash IS NULL AND new_token_hash IS NULL
      ELSE lower(current_email)<>new_email AND new_token_hash IS NOT NULL
        AND from_verified=(current_token_hash IS NULL) AND (NOT from_verified OR current_confirmed)
    END
  ) IS TRUE),
  -- The Auth principal and its original deadline belong to the session claimed at prepare.
  CONSTRAINT auth_email_change_principal CHECK (
    ROW(source_session_id,source_client_id,source_scopes,bound_claim_digest,admission_expires_at) IS NULL OR
    ROW(source_session_id,source_client_id,source_scopes,bound_claim_digest,admission_expires_at) IS NOT NULL
  ),
  CONSTRAINT auth_email_change_application CHECK ((
    (state='pending' AND source_session_id IS NULL) OR state='released'
    OR (state IN ('applying','applied','complete') AND source_session_id IS NOT NULL
      AND current_confirmed AND new_confirmed)
  ) IS TRUE),
  CONSTRAINT auth_email_change_receipt CHECK ((
    (state IN ('applied','complete') AND applied_epoch::bigint=from_epoch::bigint+1
      AND receipt_id IS NOT NULL AND notice_status IS NOT NULL)
    OR (state IN ('pending','applying','released') AND applied_epoch IS NULL AND receipt_id IS NULL AND notice_status IS NULL)
  ) IS TRUE)
);

-- Retain exact receiver custody after attempt replacement. The native erasure
-- path must tombstone these IDs before it can delete the owner.
CREATE TABLE public.auth_email_change_delivery (
  account_id text NOT NULL REFERENCES public."user"(id) ON DELETE RESTRICT,
  delivery_id text NOT NULL CHECK (octet_length(delivery_id) BETWEEN 1 AND 80),
  kind text NOT NULL CHECK (kind IN ('verify-current','verify-new','changed')),
  PRIMARY KEY(account_id,delivery_id)
);

CREATE UNIQUE INDEX auth_email_change_address_reservation ON public.auth_email_change (new_email)
WHERE state='applying';
CREATE INDEX auth_email_change_maintenance ON public.auth_email_change (account_id)
WHERE state IN ('applying','applied') OR (state='complete' AND notice_status='pending');
CREATE UNIQUE INDEX auth_user_email_normalized ON public."user" (lower(email)) WHERE email IS NOT NULL;

CREATE FUNCTION public.auth_lock_email_address(address text) RETURNS void
LANGUAGE sql STRICT AS $$
  SELECT pg_advisory_xact_lock(hashtextextended('auth-email-address:'||lower(address),0))
$$;

CREATE FUNCTION public.auth_email_change_owner_admission() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM auth_erasure_admit(NEW.account_id);
  RETURN NEW;
END $$;

CREATE FUNCTION public.auth_email_change_claim_immutable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF ROW(NEW.account_id,NEW.operation_id,NEW.from_epoch,NEW.claim_digest,NEW.from_verified,NEW.expires_at)
     IS DISTINCT FROM ROW(OLD.account_id,OLD.operation_id,OLD.from_epoch,OLD.claim_digest,OLD.from_verified,OLD.expires_at)
     OR (ROW(NEW.source_session_id,NEW.source_client_id,NEW.source_scopes,NEW.bound_claim_digest,NEW.admission_expires_at)
         IS DISTINCT FROM ROW(OLD.source_session_id,OLD.source_client_id,OLD.source_scopes,OLD.bound_claim_digest,OLD.admission_expires_at)
         AND (OLD.state<>'pending' OR NEW.state<>'applying'))
     OR (OLD.receipt_id IS NOT NULL AND
         ROW(NEW.receipt_id,NEW.applied_epoch) IS DISTINCT FROM ROW(OLD.receipt_id,OLD.applied_epoch))
     OR (OLD.current_confirmed AND NOT NEW.current_confirmed) OR (OLD.new_confirmed AND NOT NEW.new_confirmed)
     OR (OLD.notice_status='delivered' AND NEW.notice_status IS DISTINCT FROM OLD.notice_status)
     OR NOT (NEW.state=OLD.state OR (OLD.state='pending' AND NEW.state IN ('applying','released'))
         OR (OLD.state='applying' AND NEW.state IN ('applied','released'))
         OR (OLD.state='applied' AND NEW.state='complete'))
     OR (ROW(NEW.current_email,NEW.new_email,NEW.current_token_hash,NEW.new_token_hash) IS DISTINCT FROM
         ROW(OLD.current_email,OLD.new_email,OLD.current_token_hash,OLD.new_token_hash)
         AND NEW.state<>'released' AND (NEW.state<>'complete' OR NEW.notice_status IS DISTINCT FROM 'delivered'))
  THEN
    RAISE EXCEPTION 'Auth email change claim is immutable' USING ERRCODE='55000';
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION public.auth_guard_email_address() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  applying_operation uuid;
  applying_email text;
  apply_context text := current_setting('auth.email_change_operation',true);
BEGIN
  IF TG_OP='UPDATE' AND (NEW.email,NEW."emailVerified") IS NOT DISTINCT FROM
      (OLD.email,OLD."emailVerified") THEN RETURN NEW; END IF;

  SELECT operation_id,new_email INTO applying_operation,applying_email
    FROM auth_email_change WHERE account_id=NEW.id AND state='applying';
  IF FOUND AND (TG_OP<>'UPDATE' OR applying_operation::text IS DISTINCT FROM apply_context
      OR NEW.email IS DISTINCT FROM applying_email OR NOT NEW."emailVerified") THEN
    RAISE EXCEPTION 'Auth email change already applying' USING ERRCODE='55000';
  END IF;

  IF NEW.email IS NULL THEN RETURN NEW; END IF;
  PERFORM auth_lock_email_address(NEW.email);
  IF EXISTS (SELECT 1 FROM auth_email_change WHERE new_email=lower(NEW.email) AND state='applying'
      AND (account_id<>NEW.id OR operation_id::text IS DISTINCT FROM apply_context)) THEN
    RAISE EXCEPTION 'Auth email address unavailable' USING ERRCODE='23505';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER auth_email_change_claim_immutable BEFORE UPDATE ON public.auth_email_change
FOR EACH ROW EXECUTE FUNCTION public.auth_email_change_claim_immutable();
CREATE TRIGGER auth_email_change_owner_admission BEFORE INSERT OR UPDATE ON public.auth_email_change
FOR EACH ROW EXECUTE FUNCTION public.auth_email_change_owner_admission();
CREATE TRIGGER auth_email_change_delivery_admission BEFORE INSERT OR UPDATE ON public.auth_email_change_delivery
FOR EACH ROW EXECUTE FUNCTION public.auth_email_change_owner_admission();
-- Run after erasure_fence so the account gate precedes the address lock.
CREATE TRIGGER guard_email_change_address BEFORE INSERT OR UPDATE OF email,"emailVerified" ON public."user"
FOR EACH ROW EXECUTE FUNCTION public.auth_guard_email_address();

-- migrate:down
-- Forward only: a discarded applying attempt could strand a committed cutover.
