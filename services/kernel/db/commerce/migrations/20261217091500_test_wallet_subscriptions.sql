-- migrate:up
-- Accepted terms stay with the buyer. Each settled interval has its own ledger order.
CREATE TABLE commerce.test_subscription (
  book_id text NOT NULL CHECK (book_id LIKE 'test:%'),
  product text NOT NULL,
  subscription_id uuid NOT NULL,
  buyer_id uuid NOT NULL,
  plan_id text NOT NULL,
  terms jsonb NOT NULL,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  renewal_consent boolean NOT NULL,
  cancelled_at timestamptz,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  renew_before timestamptz NOT NULL CHECK (renew_before>ends_at),
  period_id uuid NOT NULL,
  PRIMARY KEY (book_id, product, subscription_id),
  CHECK (starts_at < ends_at),
  CHECK (cancelled_at IS NULL OR NOT renewal_consent)
);
CREATE INDEX test_subscription_history ON commerce.test_subscription (book_id, product, buyer_id, subscription_id);
CREATE INDEX test_subscription_active ON commerce.test_subscription (book_id, product, buyer_id, ends_at);
CREATE INDEX test_subscription_due ON commerce.test_subscription (book_id, product, ends_at, subscription_id)
  WHERE renewal_consent AND cancelled_at IS NULL;

CREATE TABLE commerce.test_subscription_period (
  book_id text NOT NULL,
  product text NOT NULL,
  subscription_id uuid NOT NULL,
  period_id uuid NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  charge_tx uuid NOT NULL,
  settlement jsonb NOT NULL,
  PRIMARY KEY (book_id, product, period_id),
  UNIQUE (book_id, product, subscription_id, starts_at),
  FOREIGN KEY (book_id, product, subscription_id)
    REFERENCES commerce.test_subscription (book_id, product, subscription_id),
  CHECK (starts_at < ends_at)
);

CREATE TABLE commerce.test_subscription_claim (
  book_id text NOT NULL,
  product text NOT NULL,
  buyer_id uuid NOT NULL,
  target text NOT NULL,
  period_id uuid NOT NULL,
  subscription_id uuid NOT NULL,
  benefit_key text NOT NULL,
  binding text NOT NULL,
  claimed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (book_id, product, buyer_id, target),
  FOREIGN KEY (book_id, product, period_id)
    REFERENCES commerce.test_subscription_period (book_id, product, period_id),
  FOREIGN KEY (book_id, product, subscription_id)
    REFERENCES commerce.test_subscription (book_id, product, subscription_id)
);
CREATE INDEX test_subscription_claims ON commerce.test_subscription_claim (book_id, product, subscription_id);

-- migrate:down
DROP TABLE commerce.test_subscription_claim;
DROP TABLE commerce.test_subscription_period;
DROP TABLE commerce.test_subscription;
