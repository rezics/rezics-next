-- migrate:up
-- NULL expiry leaves release to authenticated owner work.
ALTER TABLE economy.market_item_listing ALTER COLUMN protected_until DROP NOT NULL;

-- migrate:down
-- Forward only: owner-managed reservations must remain protected until explicitly resolved.
