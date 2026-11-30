-- migrate:up
-- Decode only when the native receipt is written. Existing executions remain readable during the upgrade.
ALTER TABLE search.public_filter_execution ADD COLUMN repair_settlement_native jsonb;

CREATE FUNCTION search.decode_public_filter_settlement() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    NEW.repair_settlement_native := semantic.public_filter_native_json(NEW.repair_settlement::jsonb);
  EXCEPTION WHEN data_exception OR raise_exception OR program_limit_exceeded THEN
    NEW.repair_settlement_native := NULL;
  END;
  RETURN NEW;
END $$;

CREATE TRIGGER decode_inserted_settlement BEFORE INSERT ON search.public_filter_execution
  FOR EACH ROW WHEN (NEW.repair_settlement IS NOT NULL OR NEW.repair_settlement_native IS NOT NULL)
  EXECUTE FUNCTION search.decode_public_filter_settlement();
CREATE TRIGGER decode_changed_settlement BEFORE UPDATE OF repair_settlement,repair_settlement_native
  ON search.public_filter_execution FOR EACH ROW EXECUTE FUNCTION search.decode_public_filter_settlement();

-- migrate:down
DROP TRIGGER decode_changed_settlement ON search.public_filter_execution;
DROP TRIGGER decode_inserted_settlement ON search.public_filter_execution;
DROP FUNCTION search.decode_public_filter_settlement();
ALTER TABLE search.public_filter_execution DROP COLUMN repair_settlement_native;
