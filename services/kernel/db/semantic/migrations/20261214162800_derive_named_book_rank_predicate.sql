-- migrate:up
-- Derive at insertion. A stored generated column would also rerun the shape
-- parser on adoption because this table has BEFORE UPDATE triggers. Older
-- captures and large predicates keep the ordinary read-side decoder.
ALTER TABLE semantic.public_filter_bootstrap ADD COLUMN book_rank_predicate jsonb;

CREATE OR REPLACE FUNCTION semantic.retain_public_filter_publication_coverage() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    IF NEW.book_rank_predicate IS NOT NULL THEN
      RAISE EXCEPTION 'Book rank predicates must be derived on attachment' USING ERRCODE='23514';
    END IF;
    IF NEW.book_request_capture IS NOT NULL AND octet_length(NEW.book_request_capture)<=1048576 THEN
      SELECT shape.rank_predicate INTO NEW.book_rank_predicate
      FROM semantic.discovery_book_view_shape(NEW.book_request_capture,true) shape
      WHERE pg_column_size(shape.rank_predicate)<=4096;
    END IF;
  ELSIF NEW.coverage_publication IS DISTINCT FROM OLD.coverage_publication
    OR NEW.book_rank_predicate IS DISTINCT FROM OLD.book_rank_predicate
    OR NEW.book_withdrawals IS DISTINCT FROM OLD.book_withdrawals
    OR NEW.book_request_capture IS DISTINCT FROM OLD.book_request_capture THEN
    RAISE EXCEPTION 'Original publication coverage binding is immutable' USING ERRCODE='23514';
  END IF;
  -- A closed attempt keeps its terminal marker without retaining visitor literals.
  IF NEW.state='aborted' THEN
    NEW.book_request_capture := NULL;
    NEW.book_rank_predicate := NULL;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER public_filter_bootstrap_publication_coverage_immutable ON semantic.public_filter_bootstrap;
CREATE TRIGGER public_filter_bootstrap_publication_coverage_immutable BEFORE INSERT OR UPDATE ON semantic.public_filter_bootstrap FOR EACH ROW EXECUTE FUNCTION semantic.retain_public_filter_publication_coverage();

-- migrate:down
DROP TRIGGER public_filter_bootstrap_publication_coverage_immutable ON semantic.public_filter_bootstrap;
CREATE TRIGGER public_filter_bootstrap_publication_coverage_immutable BEFORE UPDATE ON semantic.public_filter_bootstrap FOR EACH ROW EXECUTE FUNCTION semantic.retain_public_filter_publication_coverage();

CREATE OR REPLACE FUNCTION semantic.retain_public_filter_publication_coverage() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NEW.coverage_publication IS DISTINCT FROM OLD.coverage_publication
    OR NEW.book_withdrawals IS DISTINCT FROM OLD.book_withdrawals
    OR NEW.book_request_capture IS DISTINCT FROM OLD.book_request_capture THEN
    RAISE EXCEPTION 'Original publication coverage binding is immutable' USING ERRCODE='23514';
  END IF;
  -- A closed attempt keeps its terminal marker without retaining visitor literals.
  IF NEW.state='aborted' THEN NEW.book_request_capture := NULL; END IF;
  RETURN NEW;
END $$;

ALTER TABLE semantic.public_filter_bootstrap DROP COLUMN book_rank_predicate;
