-- migrate:up
ALTER TABLE search.discovery_copy ADD COLUMN book_write_attempt uuid;

-- A writer that reopens a copy without replacing its token owns a new intent
-- but cannot carry the previous writer's settlement authority forward.
CREATE FUNCTION search.clear_inherited_discovery_book_write_attempt() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.book_write_attempt := NULL;
  RETURN NEW;
END $$;

CREATE TRIGGER discovery_book_write_attempt_update BEFORE UPDATE ON search.discovery_copy
  FOR EACH ROW WHEN (NEW.kind='schema:Book' AND NOT NEW.settled AND NEW.book_write_attempt=OLD.book_write_attempt)
  EXECUTE FUNCTION search.clear_inherited_discovery_book_write_attempt();

-- migrate:down
DROP TRIGGER discovery_book_write_attempt_update ON search.discovery_copy;
DROP FUNCTION search.clear_inherited_discovery_book_write_attempt();
ALTER TABLE search.discovery_copy DROP COLUMN book_write_attempt;
