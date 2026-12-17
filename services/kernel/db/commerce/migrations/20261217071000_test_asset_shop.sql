-- migrate:up
-- A test book owns all three rows in the same transaction as its Economy wallet postings.
CREATE TABLE commerce.test_asset_listing (
  book_id text NOT NULL CHECK (book_id LIKE 'test:%'),
  offer_id text NOT NULL,
  definition text NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  price bigint NOT NULL CHECK (price > 0),
  active boolean NOT NULL,
  PRIMARY KEY (book_id, offer_id)
);

CREATE TABLE commerce.test_asset_order (
  book_id text NOT NULL CHECK (book_id LIKE 'test:%'),
  order_id uuid NOT NULL,
  buyer_id uuid NOT NULL,
  seller_id uuid NOT NULL,
  offer_id text NOT NULL,
  capture jsonb NOT NULL,
  gross bigint NOT NULL CHECK (gross > 0),
  refunded bigint NOT NULL DEFAULT 0 CHECK (refunded BETWEEN 0 AND gross),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  charge_tx uuid NOT NULL,
  adjustments jsonb NOT NULL DEFAULT '[]',
  settlement jsonb,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (book_id, order_id),
  CHECK (buyer_id <> seller_id),
  CHECK (settlement IS NULL OR refunded < gross)
);
CREATE UNIQUE INDEX test_asset_current ON commerce.test_asset_order (book_id, buyer_id, offer_id) WHERE refunded < gross;
CREATE INDEX test_asset_purchases ON commerce.test_asset_order (book_id, buyer_id, order_id);
CREATE INDEX test_asset_sales ON commerce.test_asset_order (book_id, seller_id, order_id);

CREATE TABLE commerce.test_asset_command (
  book_id text NOT NULL CHECK (book_id LIKE 'test:%'),
  actor_id uuid NOT NULL,
  command_key text NOT NULL,
  fingerprint text NOT NULL,
  receipt jsonb NOT NULL,
  PRIMARY KEY (book_id, actor_id, command_key)
);

-- migrate:down
DROP TABLE commerce.test_asset_command;
DROP TABLE commerce.test_asset_order;
DROP TABLE commerce.test_asset_listing;
