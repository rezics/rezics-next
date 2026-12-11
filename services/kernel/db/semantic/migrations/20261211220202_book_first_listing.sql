-- migrate:up
-- Keep admission on the original. Identity publication changes the grouping, never the evidence.
ALTER TABLE semantic.subject ADD COLUMN first_book_listing_transaction_id uuid;

CREATE FUNCTION semantic.record_first_book_listing() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.first_book_listing_transaction_id := CASE
      WHEN NEW.type = 'schema:Book' AND NEW.visibility = 'visible' THEN NEW.recorded_transaction_id END;
  ELSIF OLD.first_book_listing_transaction_id IS NOT NULL
        OR NEW.type <> 'schema:Book' OR NEW.visibility <> 'visible' THEN
    NEW.first_book_listing_transaction_id := OLD.first_book_listing_transaction_id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER first_book_listing
BEFORE INSERT OR UPDATE OF first_book_listing_transaction_id ON semantic.subject
FOR EACH ROW EXECUTE FUNCTION semantic.record_first_book_listing();

-- migrate:down
DROP TRIGGER first_book_listing ON semantic.subject;
DROP FUNCTION semantic.record_first_book_listing();
ALTER TABLE semantic.subject DROP COLUMN first_book_listing_transaction_id;
