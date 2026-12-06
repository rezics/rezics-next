-- migrate:up
ALTER TABLE search.discovery_copy
  ADD COLUMN book_rank_revision bigint,
  ADD CONSTRAINT discovery_copy_book_rank_revision_check CHECK (
    book_rank_revision IS NULL OR (kind='schema:Book' AND book_rank_revision>0)
  );

ALTER TABLE search.public_filter_repair_authority
  ADD COLUMN book_rank_floor bigint NOT NULL DEFAULT 0,
  ADD CONSTRAINT public_filter_repair_authority_book_rank_floor_check CHECK (
    book_rank_floor BETWEEN 0 AND revision
  );

CREATE INDEX discovery_copy_book_rank_revision ON search.discovery_copy
  (prefix,generation,((route/16)%4),book_rank_revision)
  WHERE kind='schema:Book' AND book_rank_revision IS NOT NULL;

-- An intent keeps the previous settlement stamp. The transaction that settles
-- the visible copy assigns the new stamp with the existing authority advance.
CREATE FUNCTION search.stamp_discovery_book_rank_copy() RETURNS trigger LANGUAGE plpgsql AS $$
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
    INSERT INTO search.public_filter_repair_authority AS a(physical_target,lane,revision)
    VALUES (NEW.prefix||'discovery-g'||NEW.generation, (NEW.route/16)%4, 1)
    ON CONFLICT (physical_target,lane) DO UPDATE SET revision=a.revision+1
    RETURNING revision INTO NEW.book_rank_revision;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER discovery_book_rank_copy_insert BEFORE INSERT ON search.discovery_copy
  FOR EACH ROW WHEN (NEW.kind='schema:Book') EXECUTE FUNCTION search.stamp_discovery_book_rank_copy();
CREATE TRIGGER discovery_book_rank_copy_update BEFORE UPDATE ON search.discovery_copy
  FOR EACH ROW WHEN (OLD.kind='schema:Book' OR NEW.kind='schema:Book')
  EXECUTE FUNCTION search.stamp_discovery_book_rank_copy();

CREATE OR REPLACE FUNCTION search.mark_public_filter_repair_copy() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='DELETE' THEN
    IF OLD.kind='schema:Book' THEN
      -- Physical removal erases the keyed witness and invalidates older lane cuts.
      INSERT INTO search.public_filter_repair_authority AS a(physical_target,lane,revision,book_rank_floor)
      VALUES (OLD.prefix||'discovery-g'||OLD.generation, (OLD.route/16)%4, 1, 1)
      ON CONFLICT (physical_target,lane) DO UPDATE SET revision=a.revision+1,book_rank_floor=a.revision+1;
    ELSE
      PERFORM search.advance_public_filter_repair_authority(OLD.prefix||'discovery-g'||OLD.generation,OLD.route/16);
    END IF;
  ELSIF NEW.kind<>'schema:Book' OR NOT NEW.settled THEN
    PERFORM search.advance_public_filter_repair_authority(NEW.prefix||'discovery-g'||NEW.generation,NEW.route/16);
  END IF;
  RETURN NULL;
END $$;

-- migrate:down
CREATE OR REPLACE FUNCTION search.mark_public_filter_repair_copy() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM search.advance_public_filter_repair_authority(OLD.prefix||'discovery-g'||OLD.generation,OLD.route/16);
  ELSE
    PERFORM search.advance_public_filter_repair_authority(NEW.prefix||'discovery-g'||NEW.generation,NEW.route/16);
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER discovery_book_rank_copy_update ON search.discovery_copy;
DROP TRIGGER discovery_book_rank_copy_insert ON search.discovery_copy;
DROP FUNCTION search.stamp_discovery_book_rank_copy();
DROP INDEX search.discovery_copy_book_rank_revision;
ALTER TABLE search.discovery_copy DROP COLUMN book_rank_revision;
ALTER TABLE search.public_filter_repair_authority DROP COLUMN book_rank_floor;
