-- migrate:up
CREATE TABLE commerce.work_subscription_renewal_state (
  route integer NOT NULL,
  subscription_id uuid NOT NULL,
  buyer_account_id uuid NOT NULL,
  creator_account_id uuid NOT NULL,
  terms jsonb NOT NULL,
  consent_transaction_id uuid NOT NULL,
  latest_payment_transaction_id uuid NOT NULL,
  latest_movement_id text NOT NULL CHECK (octet_length(latest_movement_id) BETWEEN 1 AND 256),
  latest_starts_at timestamptz NOT NULL,
  latest_ends_at timestamptz NOT NULL,
  latest_kind text NOT NULL CHECK (latest_kind IN ('initial', 'renewal')),
  latest_usable boolean NOT NULL,
  pending_starts_at timestamptz,
  cancelled_transaction_id uuid,
  cancelled_at timestamptz,
  PRIMARY KEY (route, subscription_id),
  CONSTRAINT work_subscription_renewal_state_home CHECK (
    route = get_byte(uuid_send(subscription_id), 10) * 256 + get_byte(uuid_send(subscription_id), 11)
    AND route = get_byte(uuid_send(buyer_account_id), 10) * 256 + get_byte(uuid_send(buyer_account_id), 11)
    AND buyer_account_id <> creator_account_id
  ),
  CONSTRAINT work_subscription_renewal_state_period CHECK (
    isfinite(latest_starts_at) AND isfinite(latest_ends_at) AND latest_starts_at < latest_ends_at
    AND (pending_starts_at IS NULL OR pending_starts_at = latest_ends_at)
  ),
  CONSTRAINT work_subscription_renewal_state_cancellation CHECK (
    (cancelled_transaction_id IS NULL AND cancelled_at IS NULL)
    OR (cancelled_transaction_id IS NOT NULL AND cancelled_at IS NOT NULL AND isfinite(cancelled_at))
  ),
  CONSTRAINT work_subscription_renewal_state_terms CHECK (
    jsonb_typeof(terms) = 'object' AND octet_length(terms::text) <= 2048
    AND ((terms->'livemode') = 'false'::jsonb) IS TRUE
    AND ((terms->>'providerNamespace') = 'rezics-work-subscription-test') IS TRUE
    AND ((terms->>'subscriptionId') = subscription_id::text) IS TRUE
    AND ((terms->>'buyerAccountId') = buyer_account_id::text) IS TRUE
    AND ((terms->>'creatorAccountId') = creator_account_id::text) IS TRUE
    AND (length(terms->>'consentRevision') > 0) IS TRUE
  )
);

CREATE FUNCTION commerce.guard_work_subscription_renewal_state() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.route, NEW.subscription_id, NEW.buyer_account_id, NEW.creator_account_id,
      NEW.terms, NEW.consent_transaction_id)
     IS DISTINCT FROM
     (OLD.route, OLD.subscription_id, OLD.buyer_account_id, OLD.creator_account_id,
      OLD.terms, OLD.consent_transaction_id)
     OR (OLD.cancelled_transaction_id IS NOT NULL
         AND (NEW.cancelled_transaction_id, NEW.cancelled_at)
             IS DISTINCT FROM (OLD.cancelled_transaction_id, OLD.cancelled_at)) THEN
    RAISE EXCEPTION 'Work subscription terms, consent and cancellation are immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER work_subscription_renewal_state_guard BEFORE UPDATE ON commerce.work_subscription_renewal_state
FOR EACH ROW EXECUTE FUNCTION commerce.guard_work_subscription_renewal_state();

CREATE TABLE commerce.work_subscription_renewal_attempt (
  route integer NOT NULL,
  subscription_id uuid NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  provider_key text NOT NULL CHECK (provider_key ~ '^work-renewal-v1:[a-f0-9]{64}$'),
  transaction_id uuid NOT NULL,
  previous_payment_transaction_id uuid NOT NULL,
  PRIMARY KEY (route, subscription_id, starts_at),
  FOREIGN KEY (route, subscription_id)
    REFERENCES commerce.work_subscription_renewal_state (route, subscription_id) ON DELETE CASCADE,
  CONSTRAINT work_subscription_renewal_attempt_period CHECK (
    isfinite(starts_at) AND isfinite(ends_at) AND starts_at < ends_at
  )
);

ALTER TABLE commerce.work_subscription_renewal_state
ADD CONSTRAINT work_subscription_renewal_state_pending FOREIGN KEY (route, subscription_id, pending_starts_at)
REFERENCES commerce.work_subscription_renewal_attempt (route, subscription_id, starts_at);

CREATE FUNCTION commerce.guard_work_subscription_renewal_attempt() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.route, NEW.subscription_id, NEW.starts_at, NEW.ends_at, NEW.provider_key,
      NEW.transaction_id, NEW.previous_payment_transaction_id)
     IS DISTINCT FROM
     (OLD.route, OLD.subscription_id, OLD.starts_at, OLD.ends_at, OLD.provider_key,
      OLD.transaction_id, OLD.previous_payment_transaction_id) THEN
    RAISE EXCEPTION 'Work subscription renewal attempt is immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER work_subscription_renewal_attempt_guard BEFORE UPDATE ON commerce.work_subscription_renewal_attempt
FOR EACH ROW EXECUTE FUNCTION commerce.guard_work_subscription_renewal_attempt();

-- migrate:down
-- Forward only: preserve the original consent, cancellation and reserved period evidence.
