-- migrate:up
CREATE TABLE economy.prediction_order (
  book_id text NOT NULL,
  market_id text NOT NULL,
  side text NOT NULL CHECK (side IN ('yes', 'no')),
  account_id uuid NOT NULL,
  stake bigint NOT NULL CHECK (stake > 0),
  expected_opposing_stake bigint NOT NULL CHECK (expected_opposing_stake > 0),
  PRIMARY KEY (book_id, market_id, side),
  UNIQUE (book_id, market_id, account_id),
  FOREIGN KEY (book_id, market_id) REFERENCES economy.prediction_market
);

-- migrate:down
-- Forward only: participant order consent is retained with its market.
