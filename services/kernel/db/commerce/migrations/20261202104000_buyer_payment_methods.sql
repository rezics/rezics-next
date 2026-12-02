-- migrate:up
CREATE TABLE commerce.buyer_payment_profile (
  route integer NOT NULL,
  buyer_account_id uuid NOT NULL,
  provider_namespace text NOT NULL CHECK (provider_namespace ~ '^[A-Za-z0-9_-]{1,64}$'),
  livemode boolean NOT NULL CHECK (livemode = false),
  profile_revision uuid NOT NULL,
  first_attempt_at timestamptz,
  customer_id text CHECK (customer_id ~ '^cus_[A-Za-z0-9]{1,120}$'),
  provider_erased boolean NOT NULL DEFAULT false,
  PRIMARY KEY (route, buyer_account_id, provider_namespace, livemode),
  UNIQUE (route, buyer_account_id, provider_namespace, livemode, profile_revision),
  UNIQUE (provider_namespace, livemode, customer_id),
  CONSTRAINT buyer_payment_profile_provider_attempt CHECK (customer_id IS NULL OR first_attempt_at IS NOT NULL),
  CONSTRAINT buyer_payment_profile_home CHECK (
    route = get_byte(uuid_send(buyer_account_id), 10) * 256 + get_byte(uuid_send(buyer_account_id), 11)
    AND substring(uuid_send(profile_revision) from 11 for 2) = substring(uuid_send(buyer_account_id) from 11 for 2)
  )
);

CREATE TABLE commerce.buyer_payment_setup (
  route integer NOT NULL,
  buyer_account_id uuid NOT NULL,
  provider_namespace text NOT NULL,
  livemode boolean NOT NULL,
  profile_revision uuid NOT NULL,
  setup_id uuid NOT NULL,
  request_key_hash text NOT NULL CHECK (request_key_hash ~ '^[a-f0-9]{64}$'),
  consented_at timestamptz NOT NULL,
  consent_terms text NOT NULL CHECK (consent_terms = 'on-session-reuse-v1'),
  first_attempt_at timestamptz,
  setup_intent_id text CHECK (setup_intent_id ~ '^seti_[A-Za-z0-9]{1,120}$'),
  state text NOT NULL CHECK (state IN ('pending', 'succeeded', 'canceled')),
  PRIMARY KEY (route, buyer_account_id, provider_namespace, livemode, setup_id),
  UNIQUE (route, buyer_account_id, provider_namespace, livemode, request_key_hash),
  UNIQUE (provider_namespace, livemode, setup_intent_id),
  CONSTRAINT buyer_payment_setup_profile FOREIGN KEY
    (route, buyer_account_id, provider_namespace, livemode, profile_revision)
    REFERENCES commerce.buyer_payment_profile
    (route, buyer_account_id, provider_namespace, livemode, profile_revision),
  CONSTRAINT buyer_payment_setup_home CHECK (
    substring(uuid_send(setup_id) from 11 for 2) = substring(uuid_send(buyer_account_id) from 11 for 2)
  ),
  CONSTRAINT buyer_payment_setup_provider_attempt CHECK (
    setup_intent_id IS NULL OR (state = 'pending' AND first_attempt_at IS NOT NULL)
  )
);

CREATE UNIQUE INDEX buyer_payment_setup_one_pending
ON commerce.buyer_payment_setup (route, buyer_account_id, provider_namespace, livemode)
WHERE state = 'pending';

CREATE TABLE commerce.buyer_payment_method (
  route integer NOT NULL,
  buyer_account_id uuid NOT NULL,
  provider_namespace text NOT NULL,
  livemode boolean NOT NULL,
  profile_revision uuid NOT NULL,
  method_id uuid NOT NULL,
  setup_id uuid NOT NULL,
  payment_method_id text CHECK (payment_method_id ~ '^pm_[A-Za-z0-9]{1,120}$'),
  state text NOT NULL CHECK (state IN ('ready', 'removing', 'removed')),
  PRIMARY KEY (route, buyer_account_id, provider_namespace, livemode, method_id),
  UNIQUE (route, buyer_account_id, provider_namespace, livemode, setup_id),
  UNIQUE (provider_namespace, livemode, payment_method_id),
  CONSTRAINT buyer_payment_method_profile FOREIGN KEY
    (route, buyer_account_id, provider_namespace, livemode, profile_revision)
    REFERENCES commerce.buyer_payment_profile
    (route, buyer_account_id, provider_namespace, livemode, profile_revision),
  CONSTRAINT buyer_payment_method_setup FOREIGN KEY
    (route, buyer_account_id, provider_namespace, livemode, setup_id)
    REFERENCES commerce.buyer_payment_setup
    (route, buyer_account_id, provider_namespace, livemode, setup_id),
  CONSTRAINT buyer_payment_method_home CHECK (
    substring(uuid_send(method_id) from 11 for 2) = substring(uuid_send(buyer_account_id) from 11 for 2)
  ),
  CONSTRAINT buyer_payment_method_provider_state CHECK ((payment_method_id IS NULL) = (state = 'removed'))
);

CREATE INDEX buyer_payment_method_active
ON commerce.buyer_payment_method (route, buyer_account_id, provider_namespace, livemode, method_id)
WHERE state <> 'removed';

-- migrate:down
-- Forward only: provider resources remain associated with the original buyer profile and attempt.
