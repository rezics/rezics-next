-- migrate:up
ALTER TABLE economy.hold_allocation DROP CONSTRAINT hold_allocation_purpose_check;
ALTER TABLE economy.hold_allocation ADD CONSTRAINT hold_allocation_purpose_check
  CHECK (purpose IN ('spot_fill', 'market_trade', 'withdrawal', 'prediction_position'));

CREATE TABLE economy.prediction_market (
  book_id text NOT NULL CHECK (book_id LIKE 'test:%'),
  market_id text NOT NULL CHECK (char_length(market_id) BETWEEN 1 AND 64),
  asset_id text NOT NULL,
  question text NOT NULL CHECK (char_length(question) BETWEEN 1 AND 256),
  resolution_rule text NOT NULL CHECK (char_length(resolution_rule) BETWEEN 1 AND 1024),
  source_id text NOT NULL CHECK (char_length(source_id) BETWEEN 1 AND 64),
  source_url text NOT NULL CHECK (char_length(source_url) BETWEEN 1 AND 2048),
  close_zone text NOT NULL CHECK (char_length(close_zone) BETWEEN 1 AND 64),
  closes_at timestamptz NOT NULL,
  challenge_seconds integer NOT NULL CHECK (challenge_seconds BETWEEN 1 AND 604800),
  collateral_cap bigint NOT NULL CHECK (collateral_cap >= 2),
  match_id text CHECK (char_length(match_id) BETWEEN 1 AND 64),
  resolution_id text,
  outcome text CHECK (outcome IN ('yes', 'no', 'void')),
  resolution_reason text CHECK (resolution_reason IN ('source_confirmed', 'missing_evidence', 'disputed_evidence')),
  resolved_at timestamptz,
  settled_at timestamptz,
  PRIMARY KEY (book_id, market_id),
  UNIQUE (book_id, market_id, asset_id),
  UNIQUE (book_id, resolution_id),
  FOREIGN KEY (book_id, asset_id) REFERENCES economy.asset,
  CHECK ((resolved_at IS NULL) = (resolution_id IS NULL)),
  CHECK ((resolved_at IS NULL) = (outcome IS NULL)),
  CHECK ((resolved_at IS NULL) = (resolution_reason IS NULL)),
  CHECK ((outcome = 'void') = (resolution_reason <> 'source_confirmed')),
  CHECK (settled_at IS NULL OR (match_id IS NOT NULL AND resolved_at IS NOT NULL AND settled_at >= resolved_at))
);

CREATE TABLE economy.prediction_observation (
  book_id text NOT NULL,
  market_id text NOT NULL,
  observation_id text NOT NULL CHECK (char_length(observation_id) BETWEEN 1 AND 64),
  source_reference text NOT NULL CHECK (char_length(source_reference) BETWEEN 1 AND 256),
  source_sha256 text NOT NULL CHECK (source_sha256 ~ '^[a-f0-9]{64}$'),
  source_snapshot text NOT NULL CHECK (octet_length(source_snapshot) BETWEEN 1 AND 2048),
  observed_outcome text NOT NULL CHECK (observed_outcome IN ('yes', 'no', 'ambiguous')),
  observed_at timestamptz NOT NULL,
  PRIMARY KEY (book_id, market_id, observation_id),
  FOREIGN KEY (book_id, market_id) REFERENCES economy.prediction_market
);

CREATE TABLE economy.prediction_position (
  book_id text NOT NULL,
  market_id text NOT NULL,
  asset_id text NOT NULL,
  side text NOT NULL CHECK (side IN ('yes', 'no')),
  account_id uuid NOT NULL,
  stake bigint NOT NULL CHECK (stake > 0),
  hold_id text NOT NULL,
  allocation_transaction_id uuid NOT NULL,
  return_units bigint CHECK (return_units IN (0, stake)),
  payout_units bigint CHECK (payout_units >= 0),
  terminal_transaction_id uuid,
  payout_transaction_id uuid,
  PRIMARY KEY (book_id, market_id, side),
  UNIQUE (book_id, market_id, account_id),
  UNIQUE (book_id, asset_id, allocation_transaction_id),
  UNIQUE (book_id, asset_id, terminal_transaction_id),
  UNIQUE (book_id, asset_id, payout_transaction_id),
  FOREIGN KEY (book_id, market_id, asset_id) REFERENCES economy.prediction_market (book_id, market_id, asset_id),
  FOREIGN KEY (book_id, asset_id, allocation_transaction_id) REFERENCES economy.journal,
  FOREIGN KEY (book_id, asset_id, terminal_transaction_id) REFERENCES economy.journal,
  FOREIGN KEY (book_id, asset_id, payout_transaction_id) REFERENCES economy.journal,
  CHECK ((terminal_transaction_id IS NULL) = (return_units IS NULL)),
  CHECK ((terminal_transaction_id IS NULL) = (payout_units IS NULL)),
  CHECK ((payout_transaction_id IS NOT NULL) = (COALESCE(payout_units, 0) > 0))
);

-- migrate:down
-- Forward only: market decisions and journal-linked payout evidence are immutable.
