CREATE TABLE public.work_subscription_test_attempt (
    route integer NOT NULL,
    subscription_id uuid NOT NULL,
    buyer_account_id uuid NOT NULL,
    starts_at timestamptz NOT NULL,
    ends_at timestamptz NOT NULL,
    terms jsonb NOT NULL,
    initially_renewing boolean NOT NULL,
    renewal_cancelled boolean DEFAULT false NOT NULL,
    transaction_id uuid NOT NULL,
    CONSTRAINT work_subscription_test_attempt_subscription_home CHECK (route = (get_byte(uuid_send(subscription_id), 10) * 256 + get_byte(uuid_send(subscription_id), 11))),
    CONSTRAINT work_subscription_test_attempt_buyer_home CHECK (route = (get_byte(uuid_send(buyer_account_id), 10) * 256 + get_byte(uuid_send(buyer_account_id), 11))),
    CONSTRAINT work_subscription_test_attempt_period CHECK (isfinite(starts_at) AND isfinite(ends_at) AND starts_at < ends_at),
    CONSTRAINT work_subscription_test_attempt_consent CHECK (NOT renewal_cancelled OR initially_renewing),
    CONSTRAINT work_subscription_test_attempt_test_terms CHECK (
        jsonb_typeof(terms) = 'object' AND octet_length(terms::text) <= 2048
        AND ((terms->'livemode') = 'false'::jsonb) IS TRUE
        AND ((terms->>'providerNamespace') = 'rezics-work-subscription-test') IS TRUE
        AND ((terms->>'subscriptionId') = subscription_id::text) IS TRUE
        AND ((terms->>'buyerAccountId') = buyer_account_id::text) IS TRUE
    ),
    PRIMARY KEY (route, subscription_id)
);

CREATE FUNCTION public.guard_work_subscription_test_attempt() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.route, NEW.subscription_id, NEW.buyer_account_id, NEW.starts_at, NEW.ends_at,
      NEW.terms, NEW.initially_renewing, NEW.transaction_id)
     IS DISTINCT FROM
     (OLD.route, OLD.subscription_id, OLD.buyer_account_id, OLD.starts_at, OLD.ends_at,
      OLD.terms, OLD.initially_renewing, OLD.transaction_id)
     OR (OLD.renewal_cancelled AND NOT NEW.renewal_cancelled) THEN
    RAISE EXCEPTION 'Test subscription capture and cancellation are immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER work_subscription_test_attempt_guard BEFORE UPDATE ON public.work_subscription_test_attempt
FOR EACH ROW EXECUTE FUNCTION public.guard_work_subscription_test_attempt();
