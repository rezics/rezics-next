-- migrate:up
-- Existing heads are covered by each consumer's first native scan. Only writes after that cut need a locator.
ALTER TABLE core.partition ADD COLUMN relay_head_xid xid8;
CREATE INDEX relay_head_change ON core.partition (relay_head_xid, partition_no) WHERE relay_head_xid IS NOT NULL;
CREATE FUNCTION core.mark_relay_head_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' OR (NEW.partition_no, NEW.position) IS DISTINCT FROM (OLD.partition_no, OLD.position) THEN
    NEW.relay_head_xid := pg_current_xact_id();
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER relay_head_change BEFORE INSERT OR UPDATE OF partition_no, position ON core.partition
FOR EACH ROW EXECUTE FUNCTION core.mark_relay_head_change();
ALTER TABLE core.partition ENABLE ALWAYS TRIGGER relay_head_change;

-- migrate:down
DROP TRIGGER relay_head_change ON core.partition;
DROP FUNCTION core.mark_relay_head_change();
DROP INDEX core.relay_head_change;
ALTER TABLE core.partition DROP COLUMN relay_head_xid;
