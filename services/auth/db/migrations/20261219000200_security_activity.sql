-- migrate:up
CREATE TABLE public.auth_security_activity (
    account_id text PRIMARY KEY REFERENCES public."user"(id) ON DELETE CASCADE,
    events jsonb NOT NULL CHECK (jsonb_array_length(events) <= 20)
);

-- Store no request data, peer, identity labels or identifiers for other parties.
-- A rollback of the underlying effect must also roll back the entry.
CREATE FUNCTION public.auth_security_event() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE owner_id text; event_kind text;
BEGIN
  IF TG_TABLE_NAME='session' THEN
    IF NEW."authMethods" NOT IN ('pwd','pop','pwd otp mfa','pop otp mfa') OR NEW.device_grant_id IS NOT NULL THEN
      RETURN NULL;
    END IF;
    owner_id:=NEW."userId";
    event_kind:='sign_in';
  ELSIF TG_TABLE_NAME='passkey' THEN
    IF TG_OP='DELETE' THEN
      owner_id:=OLD."userId"; event_kind:='passkey_removed';
    ELSE
      owner_id:=NEW."userId"; event_kind:='passkey_added';
    END IF;
  ELSIF TG_TABLE_NAME='account' THEN
    IF OLD.password IS NOT DISTINCT FROM NEW.password THEN RETURN NULL; END IF;
    owner_id:=NEW."userId"; event_kind:='password_changed';
  ELSIF TG_TABLE_NAME='user' THEN
    IF OLD.email IS NOT DISTINCT FROM NEW.email THEN RETURN NULL; END IF;
    owner_id:=NEW.id; event_kind:='email_changed';
  ELSIF TG_TABLE_NAME='auth_authenticator' THEN
    IF TG_OP='DELETE' THEN
      owner_id:=OLD.account_id; event_kind:='authenticator_disabled';
    ELSIF TG_OP='INSERT' THEN
      owner_id:=NEW.account_id; event_kind:='authenticator_enabled';
    ELSE
      IF OLD.factor_id=NEW.factor_id THEN RETURN NULL; END IF;
      owner_id:=NEW.account_id; event_kind:='authenticator_replaced';
    END IF;
  ELSIF TG_TABLE_NAME='auth_consent' THEN
    IF NEW.client_id NOT LIKE 'app-%' THEN RETURN NULL; END IF;
    IF TG_OP='UPDATE' AND NEW.scopes IS NOT DISTINCT FROM OLD.scopes THEN RETURN NULL; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.auth_client WHERE client_id=NEW.client_id AND developer_app IS NOT NULL) THEN
      RETURN NULL;
    END IF;
    owner_id:=NEW.account_id;
    event_kind:=CASE WHEN cardinality(NEW.scopes)=0 THEN 'app_disconnected' ELSE 'app_connected' END;
  ELSE
    RETURN NULL;
  END IF;

  -- Cleanup and cascades must never recreate history for a deleted account.
  IF NOT EXISTS (SELECT 1 FROM public."user" WHERE id=owner_id) OR
     EXISTS (SELECT 1 FROM public.auth_erasure WHERE account_id=owner_id) THEN RETURN NULL; END IF;
  PERFORM public.auth_erasure_admit(owner_id);
  INSERT INTO public.auth_security_activity AS history(account_id,events)
  VALUES (owner_id,jsonb_build_array(jsonb_build_object('kind',event_kind,'at',
    to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))))
  ON CONFLICT (account_id) DO UPDATE SET events=EXCLUDED.events || (history.events - 19);
  RETURN NULL;
END $$;

CREATE TRIGGER auth_security_account AFTER UPDATE OF password ON public.account FOR EACH ROW EXECUTE FUNCTION public.auth_security_event();
CREATE TRIGGER auth_security_authenticator AFTER INSERT OR DELETE OR UPDATE OF factor_id ON public.auth_authenticator FOR EACH ROW EXECUTE FUNCTION public.auth_security_event();
CREATE TRIGGER auth_security_consent AFTER INSERT OR UPDATE OF scopes ON public.auth_consent FOR EACH ROW EXECUTE FUNCTION public.auth_security_event();
CREATE TRIGGER auth_security_email AFTER UPDATE OF email ON public."user" FOR EACH ROW EXECUTE FUNCTION public.auth_security_event();
CREATE TRIGGER auth_security_passkey AFTER INSERT OR DELETE ON public.passkey FOR EACH ROW EXECUTE FUNCTION public.auth_security_event();
CREATE TRIGGER auth_security_session AFTER INSERT ON public.session FOR EACH ROW EXECUTE FUNCTION public.auth_security_event();

-- migrate:down
DROP TRIGGER auth_security_account ON public.account;
DROP TRIGGER auth_security_authenticator ON public.auth_authenticator;
DROP TRIGGER auth_security_consent ON public.auth_consent;
DROP TRIGGER auth_security_email ON public."user";
DROP TRIGGER auth_security_passkey ON public.passkey;
DROP TRIGGER auth_security_session ON public.session;
DROP FUNCTION public.auth_security_event();
DROP TABLE public.auth_security_activity;
