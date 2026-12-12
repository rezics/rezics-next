-- migrate:up
DROP TRIGGER public_filter_repair_copy_revision ON search.discovery_copy;

CREATE OR REPLACE FUNCTION search.mark_public_filter_repair_copy() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.kind<>'schema:Book' OR (NOT NEW.settled
    AND search.book_rank_filter_excludes(NEW.book_rank_previous_filter)
    AND search.book_rank_filter_excludes(NEW.book_rank_filter)) THEN
    PERFORM search.advance_public_filter_repair_authority(NEW.prefix||'discovery-g'||NEW.generation,NEW.route/16);
  ELSIF NOT NEW.settled THEN
    PERFORM search.record_discovery_book_rank(NEW.prefix||'discovery-g'||NEW.generation,NEW.route/16,
      NEW.book_rank_previous_filter,NEW.book_rank_filter);
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER public_filter_repair_copy_revision AFTER INSERT OR UPDATE ON search.discovery_copy
FOR EACH ROW EXECUTE FUNCTION search.mark_public_filter_repair_copy();

-- No intermediate cut is observable within one removal. Keep the exact revision
-- increment for every locator. If a lane lost any Book, place a Book last in
-- that lane's serial order, invalidating every cut before this statement.
CREATE FUNCTION search.mark_removed_discovery_copies() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  WITH changes AS (
    SELECT (prefix||'discovery-g'||generation) COLLATE "C" AS target,
           (route/16)%4 AS lane, count(*) AS steps, bool_or(kind='schema:Book') AS loses_history
    FROM removed_copies
    GROUP BY 1,2
  )
  INSERT INTO search.public_filter_repair_authority AS a
    (physical_target,lane,revision,book_rank_tip,book_rank_floor)
  SELECT target,lane,steps,
         CASE WHEN loses_history THEN steps ELSE 0 END,
         CASE WHEN loses_history THEN steps ELSE 0 END
  FROM changes
  ORDER BY target,lane
  ON CONFLICT (physical_target,lane) DO UPDATE SET
    revision=a.revision+EXCLUDED.revision,
    book_rank_tip=CASE WHEN EXCLUDED.book_rank_tip>0 THEN a.revision+EXCLUDED.revision ELSE a.book_rank_tip END,
    book_rank_floor=CASE WHEN EXCLUDED.book_rank_floor>0 THEN a.revision+EXCLUDED.revision ELSE a.book_rank_floor END;
  RETURN NULL;
END $$;

CREATE TRIGGER discovery_removal_revision AFTER DELETE ON search.discovery_copy
REFERENCING OLD TABLE AS removed_copies FOR EACH STATEMENT EXECUTE FUNCTION search.mark_removed_discovery_copies();

-- migrate:down
DROP TRIGGER discovery_removal_revision ON search.discovery_copy;
DROP FUNCTION search.mark_removed_discovery_copies();
DROP TRIGGER public_filter_repair_copy_revision ON search.discovery_copy;

CREATE OR REPLACE FUNCTION search.mark_public_filter_repair_copy() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='DELETE' THEN
    IF OLD.kind='schema:Book' THEN
      -- Physical removal erases the keyed witness and invalidates older lane cuts.
      PERFORM search.advance_discovery_book_rank(OLD.prefix||'discovery-g'||OLD.generation,OLD.route/16,true);
    ELSE
      PERFORM search.advance_public_filter_repair_authority(OLD.prefix||'discovery-g'||OLD.generation,OLD.route/16);
    END IF;
  ELSIF NEW.kind<>'schema:Book' OR (NOT NEW.settled
    AND search.book_rank_filter_excludes(NEW.book_rank_previous_filter)
    AND search.book_rank_filter_excludes(NEW.book_rank_filter)) THEN
    PERFORM search.advance_public_filter_repair_authority(NEW.prefix||'discovery-g'||NEW.generation,NEW.route/16);
  ELSIF NOT NEW.settled THEN
    PERFORM search.record_discovery_book_rank(NEW.prefix||'discovery-g'||NEW.generation,NEW.route/16,
      NEW.book_rank_previous_filter,NEW.book_rank_filter);
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER public_filter_repair_copy_revision AFTER INSERT OR UPDATE OR DELETE ON search.discovery_copy
FOR EACH ROW EXECUTE FUNCTION search.mark_public_filter_repair_copy();
