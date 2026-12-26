-- migrate:up
CREATE INDEX asset_market_payment_page ON economy.asset (book_id, asset_id) WHERE transferable;

-- migrate:down
DROP INDEX economy.asset_market_payment_page;
