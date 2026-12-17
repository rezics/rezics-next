-- migrate:up
-- A successful checkout consumes one campaign use even if its orders are later refunded.
CREATE TABLE economy.promotion_redemption (
  book_id text NOT NULL,
  campaign_id text NOT NULL,
  checkout_id uuid NOT NULL,
  buyer_id uuid NOT NULL,
  asset_id text NOT NULL,
  discount bigint NOT NULL CHECK (discount > 0),
  redeemed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (book_id, campaign_id, checkout_id)
);
CREATE INDEX promotion_by_buyer ON economy.promotion_redemption (book_id, campaign_id, buyer_id);

-- migrate:down
DROP TABLE economy.promotion_redemption;
