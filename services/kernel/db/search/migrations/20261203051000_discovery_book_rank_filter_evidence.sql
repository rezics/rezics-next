-- migrate:up
ALTER TABLE search.discovery_copy
  ADD COLUMN book_rank_filter jsonb,
  ADD COLUMN book_rank_previous_filter jsonb,
  ADD CONSTRAINT discovery_copy_book_rank_filter_check CHECK (
    (book_rank_filter IS NULL OR (kind='schema:Book' AND jsonb_typeof(book_rank_filter)='object'
      AND octet_length(book_rank_filter::text)<=6000))
    AND (book_rank_previous_filter IS NULL OR (kind='schema:Book' AND NOT settled
      AND jsonb_typeof(book_rank_previous_filter)='object' AND octet_length(book_rank_previous_filter::text)<=6000))
  );

CREATE OR REPLACE FUNCTION search.stamp_discovery_book_rank_copy() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='UPDATE' THEN
    IF (OLD.route,OLD.source_id,OLD.prefix,OLD.generation,OLD.kind) IS DISTINCT FROM
       (NEW.route,NEW.source_id,NEW.prefix,NEW.generation,NEW.kind) THEN
      RAISE EXCEPTION 'Discovery Book copy identity is immutable';
    END IF;
    NEW.book_rank_revision := OLD.book_rank_revision;
  ELSE
    NEW.book_rank_revision := NULL;
  END IF;
  IF NEW.settled THEN
    NEW.book_rank_previous_filter := NULL;
    NEW.book_rank_revision := search.advance_discovery_book_rank(
      NEW.prefix||'discovery-g'||NEW.generation,NEW.route/16,false);
  END IF;
  RETURN NEW;
END $$;

-- migrate:down
CREATE OR REPLACE FUNCTION search.stamp_discovery_book_rank_copy() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='UPDATE' THEN
    IF (OLD.route,OLD.source_id,OLD.prefix,OLD.generation,OLD.kind) IS DISTINCT FROM
       (NEW.route,NEW.source_id,NEW.prefix,NEW.generation,NEW.kind) THEN
      RAISE EXCEPTION 'Discovery Book copy identity is immutable';
    END IF;
    NEW.book_rank_revision := OLD.book_rank_revision;
  ELSE
    NEW.book_rank_revision := NULL;
  END IF;
  IF NEW.settled THEN
    NEW.book_rank_revision := search.advance_discovery_book_rank(
      NEW.prefix||'discovery-g'||NEW.generation,NEW.route/16,false);
  END IF;
  RETURN NEW;
END $$;

ALTER TABLE search.discovery_copy
  DROP COLUMN book_rank_previous_filter,
  DROP COLUMN book_rank_filter;
