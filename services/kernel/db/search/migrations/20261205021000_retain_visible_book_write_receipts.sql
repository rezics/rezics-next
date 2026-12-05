-- migrate:up
ALTER TABLE search.discovery_copy
  ADD COLUMN book_write_sequence bigint,
  ADD COLUMN book_write_primary_term bigint,
  ADD COLUMN book_write_index_uuid text,
  ADD COLUMN book_write_allocation uuid,
  ADD CONSTRAINT discovery_copy_book_write_receipt_check CHECK (
    num_nonnulls(book_write_sequence, book_write_primary_term, book_write_index_uuid, book_write_allocation) = 0
    OR (
      num_nonnulls(book_write_sequence, book_write_primary_term, book_write_index_uuid, book_write_allocation) = 4
      AND kind = 'schema:Book' AND settled AND NOT deleted AND book_write_attempt IS NOT NULL
      AND book_write_sequence >= 0 AND book_write_primary_term > 0 AND book_write_index_uuid <> ''
    )
  );

CREATE FUNCTION search.clear_inherited_discovery_book_write_receipt() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.book_write_sequence := NULL;
  NEW.book_write_primary_term := NULL;
  NEW.book_write_index_uuid := NULL;
  NEW.book_write_allocation := NULL;
  RETURN NEW;
END $$;

-- A receipt describes one settled native attempt and its exact source position.
CREATE TRIGGER discovery_book_write_receipt_update BEFORE UPDATE ON search.discovery_copy
  FOR EACH ROW WHEN (
    OLD.book_write_sequence IS NOT NULL AND (
      NOT NEW.settled OR NEW.deleted OR
      (OLD.route,OLD.source_id,OLD.prefix,OLD.generation,OLD.kind,OLD.position,OLD.book_write_attempt)
        IS DISTINCT FROM
      (NEW.route,NEW.source_id,NEW.prefix,NEW.generation,NEW.kind,NEW.position,NEW.book_write_attempt)
    )
  ) EXECUTE FUNCTION search.clear_inherited_discovery_book_write_receipt();

-- migrate:down
DROP TRIGGER discovery_book_write_receipt_update ON search.discovery_copy;
DROP FUNCTION search.clear_inherited_discovery_book_write_receipt();
ALTER TABLE search.discovery_copy
  DROP CONSTRAINT discovery_copy_book_write_receipt_check,
  DROP COLUMN book_write_sequence,
  DROP COLUMN book_write_primary_term,
  DROP COLUMN book_write_index_uuid,
  DROP COLUMN book_write_allocation;
