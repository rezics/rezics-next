-- migrate:up
-- Each Account writer already locks and updates its native home census in the same transaction.
ALTER TABLE access.account_discovery_population ADD COLUMN last_discovery_transaction xid8;
CREATE INDEX account_discovery_population_transaction ON access.account_discovery_population(last_discovery_transaction)
  WHERE last_discovery_transaction IS NOT NULL;
CREATE FUNCTION access.stamp_discovery_population() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.last_discovery_transaction := pg_current_xact_id();
  RETURN NEW;
END
$$;
CREATE TRIGGER stamp_discovery_population BEFORE INSERT OR UPDATE OF partition_no,revision,claim_revision,population
  ON access.account_discovery_population FOR EACH ROW EXECUTE FUNCTION access.stamp_discovery_population();

-- Missing native homes invalidate complete population evidence. The normal Account update
-- never changes this sparse set. Restoring a home also stamps the inserting transaction.
CREATE TABLE access.discovery_missing_home (
  partition_no integer PRIMARY KEY CHECK (partition_no BETWEEN 0 AND 4095)
);
INSERT INTO access.discovery_missing_home(partition_no)
SELECT home FROM generate_series(0,4095) home
WHERE NOT EXISTS (SELECT FROM access.account_discovery_population WHERE partition_no=home);
CREATE INDEX account_discovery_population_invalid ON access.account_discovery_population(partition_no)
  WHERE revision <= 0 OR claim_revision <= 0;
CREATE FUNCTION access.track_discovery_home() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='TRUNCATE' THEN
    INSERT INTO access.discovery_missing_home SELECT generate_series(0,4095) ON CONFLICT DO NOTHING;
  ELSE
    IF TG_OP IN ('DELETE','UPDATE') THEN
      INSERT INTO access.discovery_missing_home VALUES (OLD.partition_no) ON CONFLICT DO NOTHING;
    END IF;
    IF TG_OP IN ('INSERT','UPDATE') THEN
      DELETE FROM access.discovery_missing_home WHERE partition_no=NEW.partition_no;
    END IF;
  END IF;
  RETURN NULL;
END
$$;
CREATE TRIGGER discovery_home_membership AFTER INSERT OR DELETE OR UPDATE OF partition_no
  ON access.account_discovery_population FOR EACH ROW EXECUTE FUNCTION access.track_discovery_home();
CREATE TRIGGER discovery_home_truncated AFTER TRUNCATE ON access.account_discovery_population
  FOR EACH STATEMENT EXECUTE FUNCTION access.track_discovery_home();

-- Check both later allocations and older transactions that were in flight at START.
CREATE FUNCTION access.discovery_population_current(original pg_snapshot) RETURNS boolean
LANGUAGE sql STABLE STRICT AS $$
  SELECT NOT EXISTS (SELECT FROM access.discovery_missing_home)
    AND NOT EXISTS (SELECT FROM access.account_discovery_population WHERE revision <= 0 OR claim_revision <= 0)
    AND NOT EXISTS (
    SELECT FROM access.account_discovery_population WHERE last_discovery_transaction >= pg_snapshot_xmax(original)
  ) AND NOT EXISTS (
    SELECT FROM pg_snapshot_xip(original) pending(id)
    JOIN access.account_discovery_population census ON census.last_discovery_transaction = pending.id
  )
$$;

-- migrate:down
DROP FUNCTION access.discovery_population_current(pg_snapshot);
DROP TRIGGER discovery_home_truncated ON access.account_discovery_population;
DROP TRIGGER discovery_home_membership ON access.account_discovery_population;
DROP FUNCTION access.track_discovery_home();
DROP INDEX access.account_discovery_population_invalid;
DROP TABLE access.discovery_missing_home;
DROP TRIGGER stamp_discovery_population ON access.account_discovery_population;
DROP FUNCTION access.stamp_discovery_population();
DROP INDEX access.account_discovery_population_transaction;
ALTER TABLE access.account_discovery_population DROP COLUMN last_discovery_transaction;
