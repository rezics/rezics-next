-- migrate:up
-- Existing heads and future fact writes enter the next ten-minute UTC slot.
-- The stable default includes pre-existing, unbuilt owners without a data UPDATE.
CREATE FUNCTION library.next_owner_index_slot() RETURNS timestamptz
  LANGUAGE sql STABLE AS $$
  SELECT date_bin(interval '10 minutes',statement_timestamp(),timestamptz '2000-01-01 00:00:00+00')
    + interval '10 minutes'
$$;

ALTER TABLE library.fact_source_head
  ADD COLUMN owner_index_due_at timestamptz DEFAULT library.next_owner_index_slot(),
  ADD COLUMN owner_index_attempt uuid,
  ADD COLUMN owner_index_failures integer NOT NULL DEFAULT 0;
CREATE INDEX owner_index_due ON library.fact_source_head (owner_index_due_at,route,account_id)
  WHERE owner_index_due_at IS NOT NULL;

-- Only lease and scheduling writes are outside the writer fence. Keep the
-- original INSERT, DELETE and even no-op UPDATE coverage on every source field.
CREATE OR REPLACE TRIGGER native_source_writer
  AFTER INSERT OR DELETE OR UPDATE OF route,account_id,generation ON library.fact_source_head
  FOR EACH ROW EXECUTE FUNCTION library.advance_native_source_fence();

-- Retain an earlier pending page or lease. The page rereads under this same
-- head lock, so a write after settlement always reopens an idle owner.
CREATE FUNCTION library.wake_owner_index() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.owner_index_due_at IS NULL THEN
    NEW.owner_index_due_at := library.next_owner_index_slot();
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER owner_index_wake BEFORE UPDATE OF route,account_id,generation ON library.fact_source_head
  FOR EACH ROW EXECUTE FUNCTION library.wake_owner_index();

-- migrate:down
DROP TRIGGER owner_index_wake ON library.fact_source_head;
DROP FUNCTION library.wake_owner_index();
CREATE OR REPLACE TRIGGER native_source_writer AFTER INSERT OR DELETE OR UPDATE ON library.fact_source_head
  FOR EACH ROW EXECUTE FUNCTION library.advance_native_source_fence();
DROP INDEX library.owner_index_due;
ALTER TABLE library.fact_source_head DROP COLUMN owner_index_failures, DROP COLUMN owner_index_attempt,
  DROP COLUMN owner_index_due_at;
DROP FUNCTION library.next_owner_index_slot();
