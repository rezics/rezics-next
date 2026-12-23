-- migrate:up
-- Attachments share the exact indexed owner, session or reservation that already
-- participates in native erasure. No separate account or client cursor is needed.
ALTER TABLE public.auth_signup_passkey ADD COLUMN retire_at timestamptz NOT NULL;
CREATE INDEX auth_signup_passkey_retire ON public.auth_signup_passkey(retire_at,registration_id);

CREATE FUNCTION public.auth_signup_admission() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE source auth_registration_stage%ROWTYPE;
BEGIN
  SELECT account_id,expires_at INTO source.account_id,source.expires_at
    FROM auth_registration_stage WHERE registration_id=NEW.registration_id
      AND creation_context_version=1 AND creation_binding IS NULL AND creation_context IS NULL
      AND expired_at IS NULL AND expires_at>statement_timestamp();
  IF NOT FOUND OR NEW.expires_at>source.expires_at THEN
    RAISE EXCEPTION 'Auth signup source unavailable' USING ERRCODE='55000';
  END IF;
  IF TG_OP='UPDATE' AND (ROW(OLD.registration_id,OLD.challenge,OLD.email_hash,OLD.expires_at)
       IS DISTINCT FROM ROW(NEW.registration_id,NEW.challenge,NEW.email_hash,NEW.expires_at)
       OR (OLD.cancelled AND NOT NEW.cancelled) OR (OLD.consumed AND NOT NEW.consumed)) THEN
    RAISE EXCEPTION 'Auth signup source is immutable' USING ERRCODE='55000';
  END IF;
  PERFORM auth_erasure_admit(source.account_id);
  NEW.retire_at:=source.expires_at;
  RETURN NEW;
END $$;
CREATE TRIGGER auth_signup_passkey_admit BEFORE INSERT OR UPDATE ON public.auth_signup_passkey
FOR EACH ROW EXECUTE FUNCTION public.auth_signup_admission();

CREATE FUNCTION public.auth_admit_session_child(source_id text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE parent session%ROWTYPE;
BEGIN
  SELECT "userId","clientId",erasure_human_id,erasure_operator_id,erasure_client_owner_id,erasure_source_client_owner_id
  INTO parent."userId",parent."clientId",parent.erasure_human_id,parent.erasure_operator_id,
       parent.erasure_client_owner_id,parent.erasure_source_client_owner_id
  FROM session WHERE id=source_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Auth session unavailable' USING ERRCODE='55000'; END IF;
  PERFORM auth_erasure_admit_client(parent."clientId");
  PERFORM auth_erasure_admit(parent."userId");
  PERFORM auth_erasure_admit(parent.erasure_human_id);
  PERFORM auth_erasure_admit(parent.erasure_operator_id);
  PERFORM auth_erasure_admit(parent.erasure_client_owner_id);
  PERFORM auth_erasure_admit(parent.erasure_source_client_owner_id);
END $$;

CREATE FUNCTION public.auth_session_child_admission() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='UPDATE' AND OLD.session_id IS DISTINCT FROM NEW.session_id THEN
    RAISE EXCEPTION 'Auth session attachment is immutable' USING ERRCODE='55000';
  END IF;
  PERFORM auth_admit_session_child(NEW.session_id);
  RETURN NEW;
END $$;
CREATE TRIGGER auth_browser_binding_admit BEFORE INSERT OR UPDATE ON public.auth_browser_binding
FOR EACH ROW EXECUTE FUNCTION public.auth_session_child_admission();
CREATE TRIGGER auth_installation_session_admit BEFORE INSERT OR UPDATE ON public.auth_installation_session
FOR EACH ROW EXECUTE FUNCTION public.auth_session_child_admission();
CREATE TRIGGER auth_vault_review_admit BEFORE INSERT OR UPDATE ON public.auth_vault_review
FOR EACH ROW EXECUTE FUNCTION public.auth_session_child_admission();

CREATE OR REPLACE FUNCTION public.auth_authenticator_owner_admission() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='UPDATE' AND OLD.account_id IS DISTINCT FROM NEW.account_id THEN
    RAISE EXCEPTION 'Auth credential owner is immutable' USING ERRCODE='55000';
  END IF;
  IF TG_TABLE_NAME IN ('auth_authenticator_challenge','auth_device_challenge') THEN
    IF TG_OP='UPDATE' AND OLD.client_id IS DISTINCT FROM NEW.client_id THEN
      RAISE EXCEPTION 'Auth challenge client is immutable' USING ERRCODE='55000';
    END IF;
    PERFORM auth_erasure_admit_client(NEW.client_id);
  END IF;
  IF TG_TABLE_NAME='auth_device_challenge' THEN
    IF TG_OP='UPDATE' AND OLD.previous_session IS DISTINCT FROM NEW.previous_session THEN
      RAISE EXCEPTION 'Auth prior session is immutable' USING ERRCODE='55000';
    END IF;
    IF NEW.previous_session IS NOT NULL THEN PERFORM auth_admit_session_child(NEW.previous_session); END IF;
  END IF;
  PERFORM auth_erasure_admit(NEW.account_id);
  RETURN NEW;
END $$;

-- One prior login or client can occur on many subjects' pending approvals.
DROP INDEX public.auth_device_challenge_session;
DROP INDEX public.auth_device_challenge_client;
DROP INDEX public.auth_device_challenge_owner;
DROP INDEX public.auth_installation_owner;
CREATE INDEX auth_device_challenge_session ON public.auth_device_challenge(previous_session,challenge_hash);
CREATE INDEX auth_device_challenge_client ON public.auth_device_challenge(client_id,challenge_hash);
CREATE INDEX auth_device_challenge_owner ON public.auth_device_challenge(account_id,challenge_hash);
CREATE INDEX auth_installation_owner ON public.auth_installation(account_id,id);

CREATE FUNCTION public.auth_passwordless_children_empty() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME='auth_client' THEN
    IF EXISTS(SELECT 1 FROM auth_device_challenge WHERE client_id=OLD.client_id) THEN
      RAISE EXCEPTION 'Auth native client children remain' USING ERRCODE='55000';
    END IF;
  ELSIF EXISTS(SELECT 1 FROM auth_device_challenge WHERE account_id=OLD.id)
     OR EXISTS(SELECT 1 FROM auth_device_policy WHERE account_id=OLD.id)
     OR EXISTS(SELECT 1 FROM auth_recovery_hold WHERE account_id=OLD.id)
     OR EXISTS(SELECT 1 FROM auth_recovery_mail WHERE account_id=OLD.id)
     OR EXISTS(SELECT 1 FROM auth_recovery_kit WHERE account_id=OLD.id) THEN
    RAISE EXCEPTION 'Auth native user children remain' USING ERRCODE='55000';
  END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER erasure_passwordless_children BEFORE DELETE ON public.auth_client
FOR EACH ROW EXECUTE FUNCTION public.auth_passwordless_children_empty();
CREATE TRIGGER erasure_passwordless_children BEFORE DELETE ON public."user"
FOR EACH ROW EXECUTE FUNCTION public.auth_passwordless_children_empty();

-- Each private message has its own opaque copy locator. Capture it in the
-- actual proof transaction, before the existing single-disclosure transition.
ALTER TABLE public.auth_signup_passkey ADD COLUMN delivery_id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE;
ALTER TABLE public.auth_recovery_mail ADD COLUMN delivery_id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE;
ALTER TABLE public.auth_recovery_hold ADD COLUMN delivery_id uuid UNIQUE;
ALTER TABLE public.auth_recovery_copy_source
  DROP CONSTRAINT auth_recovery_copy_source_producer_check,
  DROP CONSTRAINT auth_recovery_copy_source_source_component_check,
  ADD CONSTRAINT auth_recovery_copy_provenance CHECK (
    (producer='better-auth-reset/1.8.0-beta.2/source-v1' AND source_component='verification')
    OR (producer='account-mail/1' AND source_component IN
      ('auth_signup_passkey','auth_recovery_mail','auth_recovery_hold'))
  );

-- Only the original reset producer can satisfy a Better Auth reset obligation.
CREATE OR REPLACE FUNCTION public.auth_recovery_copy_producer_cut() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS(SELECT 1 FROM verification WHERE id=NEW.id AND erasure_format='reset-v1'
      AND erasure_role_xid=txid_current())
    AND NOT EXISTS(SELECT 1 FROM auth_recovery_copy_source WHERE delivery_id=NEW.id
      AND producer='better-auth-reset/1.8.0-beta.2/source-v1' AND erasure_role_xid=txid_current()) THEN
    RAISE EXCEPTION 'Auth recovery Source producer unavailable' USING ERRCODE='55000';
  END IF;
  RETURN NULL;
END $$;

CREATE FUNCTION public.auth_account_mail_capture() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF pg_trigger_depth()<2 OR NEW.status<>'intent' OR NEW.attempts<>0 OR NEW.attempted_at IS NOT NULL
     OR NEW.code<>'receiving-adapter-unavailable' THEN
    RAISE EXCEPTION 'Auth account mail source unavailable' USING ERRCODE='55000';
  END IF;
  IF NEW.source_component='auth_signup_passkey' THEN
    SELECT s.account_id,p.expires_at INTO NEW.account_id,NEW.expires_at
      FROM auth_signup_passkey p JOIN auth_registration_stage s USING(registration_id)
      WHERE p.delivery_id=NEW.delivery_id::uuid AND NOT p.cancelled AND NOT p.consumed;
  ELSIF NEW.source_component='auth_recovery_mail' THEN
    SELECT account_id,expires_at INTO NEW.account_id,NEW.expires_at
      FROM auth_recovery_mail WHERE delivery_id=NEW.delivery_id::uuid;
  ELSIF NEW.source_component='auth_recovery_hold' THEN
    SELECT account_id,CASE WHEN proof_hash IS NULL THEN ready_at ELSE challenge_until END
      INTO NEW.account_id,NEW.expires_at FROM auth_recovery_hold
      WHERE delivery_id=NEW.delivery_id::uuid AND proof_reference IS NULL;
  ELSE
    RAISE EXCEPTION 'Auth account mail component unavailable' USING ERRCODE='55000';
  END IF;
  IF NOT FOUND OR NEW.expires_at<=statement_timestamp() THEN
    RAISE EXCEPTION 'Auth account mail source unavailable' USING ERRCODE='55000';
  END IF;
  PERFORM auth_erasure_admit(NEW.account_id);
  IF EXISTS(SELECT 1 FROM auth_erasure WHERE account_id=NEW.account_id) THEN
    RAISE EXCEPTION 'Auth erasure fence' USING ERRCODE='55000';
  END IF;
  NEW.created_at:=statement_timestamp();
  NEW.erasure_role_xid:=txid_current();
  NEW.erasure_role_version:=1;
  RETURN NEW;
END $$;

DROP TRIGGER recovery_copy_capture ON public.auth_recovery_copy_source;
CREATE TRIGGER recovery_copy_capture BEFORE INSERT ON public.auth_recovery_copy_source
FOR EACH ROW WHEN (NEW.producer='better-auth-reset/1.8.0-beta.2/source-v1')
EXECUTE FUNCTION public.auth_recovery_copy_capture();
CREATE TRIGGER account_mail_capture BEFORE INSERT ON public.auth_recovery_copy_source
FOR EACH ROW WHEN (NEW.producer='account-mail/1')
EXECUTE FUNCTION public.auth_account_mail_capture();

CREATE FUNCTION public.auth_account_mail_intent() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.delivery_id IS NOT NULL AND (TG_OP='INSERT' OR NEW.delivery_id IS DISTINCT FROM OLD.delivery_id) THEN
    INSERT INTO auth_recovery_copy_source(delivery_id,producer,source_component)
      VALUES(NEW.delivery_id::text,'account-mail/1',TG_TABLE_NAME);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER signup_mail_intent AFTER INSERT OR UPDATE OF delivery_id ON public.auth_signup_passkey
FOR EACH ROW EXECUTE FUNCTION public.auth_account_mail_intent();
CREATE TRIGGER contact_mail_intent AFTER INSERT OR UPDATE OF delivery_id ON public.auth_recovery_mail
FOR EACH ROW EXECUTE FUNCTION public.auth_account_mail_intent();
CREATE TRIGGER recovery_mail_intent AFTER INSERT OR UPDATE OF delivery_id ON public.auth_recovery_hold
FOR EACH ROW EXECUTE FUNCTION public.auth_account_mail_intent();

-- migrate:down
-- Forward only. Erasure admission and outstanding copy custody must survive.
