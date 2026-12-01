-- migrate:up
-- Drain instrument-first writers before locking orders and backfilling the projection.
LOCK TABLE economy.spot_instrument IN EXCLUSIVE MODE;
LOCK TABLE economy.spot_order IN SHARE ROW EXCLUSIVE MODE;

CREATE TABLE economy.spot_price_level (
  book_id text NOT NULL,
  instrument_id text NOT NULL,
  side text NOT NULL CHECK (side IN ('buy', 'sell')),
  price bigint NOT NULL CHECK (price > 0),
  remaining_lots numeric(38, 0) NOT NULL CHECK (remaining_lots > 0),
  PRIMARY KEY (book_id, instrument_id, side, price),
  FOREIGN KEY (book_id, instrument_id) REFERENCES economy.spot_instrument (book_id, instrument_id)
);

CREATE FUNCTION economy.refresh_spot_price_level() RETURNS trigger
LANGUAGE plpgsql
SET search_path TO pg_catalog
AS $$
DECLARE
  prior_lots bigint := 0;
  resting_lots bigint := 0;
  removed_lots bigint;
  level_lots numeric(38, 0);
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.status = 'resting' THEN
    prior_lots := OLD.remaining_lots;
  END IF;
  IF NEW.status = 'resting' THEN
    resting_lots := NEW.remaining_lots;
  END IF;

  IF resting_lots > prior_lots THEN
    INSERT INTO economy.spot_price_level AS level (book_id, instrument_id, side, price, remaining_lots)
    VALUES (NEW.book_id, NEW.instrument_id, NEW.side, NEW.price, resting_lots - prior_lots)
    ON CONFLICT (book_id, instrument_id, side, price)
    DO UPDATE SET remaining_lots = level.remaining_lots + EXCLUDED.remaining_lots;
  ELSIF resting_lots < prior_lots THEN
    removed_lots := prior_lots - resting_lots;
    SELECT level.remaining_lots INTO level_lots
    FROM economy.spot_price_level AS level
    WHERE level.book_id = NEW.book_id AND level.instrument_id = NEW.instrument_id
      AND level.side = NEW.side AND level.price = NEW.price
    FOR UPDATE;

    IF level_lots IS NULL OR level_lots < removed_lots THEN
      RAISE EXCEPTION 'Spot price level does not cover its resting order';
    ELSIF level_lots = removed_lots THEN
      DELETE FROM economy.spot_price_level
      WHERE book_id = NEW.book_id AND instrument_id = NEW.instrument_id AND side = NEW.side AND price = NEW.price;
    ELSE
      UPDATE economy.spot_price_level SET remaining_lots = level_lots - removed_lots
      WHERE book_id = NEW.book_id AND instrument_id = NEW.instrument_id AND side = NEW.side AND price = NEW.price;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER spot_order_price_level
AFTER INSERT OR UPDATE OF remaining_lots, status ON economy.spot_order
FOR EACH ROW EXECUTE FUNCTION economy.refresh_spot_price_level();

INSERT INTO economy.spot_price_level (book_id, instrument_id, side, price, remaining_lots)
SELECT book_id, instrument_id, side, price, sum(remaining_lots)
FROM economy.spot_order
WHERE status = 'resting'
GROUP BY book_id, instrument_id, side, price;

-- migrate:down
LOCK TABLE economy.spot_instrument IN EXCLUSIVE MODE;
LOCK TABLE economy.spot_order IN SHARE ROW EXCLUSIVE MODE;

DROP TRIGGER spot_order_price_level ON economy.spot_order;
DROP FUNCTION economy.refresh_spot_price_level();
DROP TABLE economy.spot_price_level;
