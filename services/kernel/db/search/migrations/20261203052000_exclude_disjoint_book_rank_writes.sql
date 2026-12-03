-- migrate:up
-- The ordinary ranked family requires a keyword and a unit-one word count.
-- Unknown operands (including overflow) never establish exclusion.
CREATE FUNCTION search.book_rank_filter_excludes(value jsonb)
RETURNS boolean LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT coalesce($1->'keywords'='[]'::jsonb OR $1->'wordCount'='[]'::jsonb,false)
$$;

-- A large number of verified disjoint writes cannot turn the cut into a scan.
CREATE INDEX discovery_book_rank_unproved_intent ON search.discovery_copy (prefix,generation)
  WHERE kind='schema:Book' AND NOT settled
    AND NOT (search.book_rank_filter_excludes(book_rank_previous_filter)
      AND search.book_rank_filter_excludes(book_rank_filter));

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
    IF TG_OP='UPDATE' AND NOT OLD.settled AND OLD.position=NEW.position AND OLD.deleted=NEW.deleted
      AND OLD.book_rank_filter=NEW.book_rank_filter
      AND search.book_rank_filter_excludes(OLD.book_rank_previous_filter)
      AND search.book_rank_filter_excludes(NEW.book_rank_filter) THEN
      PERFORM search.advance_public_filter_repair_authority(
        NEW.prefix||'discovery-g'||NEW.generation,NEW.route/16);
    ELSE
      NEW.book_rank_revision := search.advance_discovery_book_rank(
        NEW.prefix||'discovery-g'||NEW.generation,NEW.route/16,false);
    END IF;
    NEW.book_rank_previous_filter := NULL;
  END IF;
  RETURN NEW;
END $$;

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
    PERFORM search.advance_discovery_book_rank(NEW.prefix||'discovery-g'||NEW.generation,NEW.route/16,false);
  END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION search.discovery_book_rank_copy_cut(target text,index_uuid text)
RETURNS jsonb LANGUAGE sql STABLE AS $$
  WITH name(parts) AS (SELECT regexp_match($1,'^(.+)discovery-g([1-9][0-9]*)$'))
  SELECT jsonb_build_object(
    'allocation',g.incarnation::text,
    'lineage',core.subject_retention_store_v1()||'/'||restore.restore_generation::text||'/book-facets-v1',
    'lanes',(
      SELECT jsonb_agg(coalesce(a.book_rank_tip,0)::text ORDER BY lane.number)
      FROM generate_series(0,3) lane(number)
      LEFT JOIN search.public_filter_repair_authority a
        ON (a.physical_target,a.lane)=($1,lane.number)
    )
  )
  FROM name
  JOIN search.discovery_generation g ON (g.partition_no,g.prefix,g.generation,g.index_uuid)=
    (0,name.parts[1],CASE WHEN pg_input_is_valid(name.parts[2],'bigint') THEN name.parts[2]::bigint END,$2)
  JOIN dbos.workflow_writer_fence_domain restore ON restore.singleton
  WHERE g.state IN ('ready','active','retiring')
    AND NOT EXISTS (SELECT FROM search.discovery_copy c
      WHERE (c.prefix,c.generation,c.kind)=(g.prefix,g.generation,'schema:Book') AND NOT c.settled
      AND NOT (search.book_rank_filter_excludes(c.book_rank_previous_filter)
        AND search.book_rank_filter_excludes(c.book_rank_filter)))
    AND NOT EXISTS (SELECT FROM search.identity_receiving_native_pending p WHERE p.physical_target=$1)
$$;

-- migrate:down
CREATE OR REPLACE FUNCTION search.discovery_book_rank_copy_cut(target text,index_uuid text)
RETURNS jsonb LANGUAGE sql STABLE AS $$
  WITH name(parts) AS (SELECT regexp_match($1,'^(.+)discovery-g([1-9][0-9]*)$'))
  SELECT jsonb_build_object(
    'allocation',g.incarnation::text,
    'lineage',core.subject_retention_store_v1()||'/'||restore.restore_generation::text,
    'lanes',(
      SELECT jsonb_agg(coalesce(a.book_rank_tip,0)::text ORDER BY lane.number)
      FROM generate_series(0,3) lane(number)
      LEFT JOIN search.public_filter_repair_authority a
        ON (a.physical_target,a.lane)=($1,lane.number)
    )
  )
  FROM name
  JOIN search.discovery_generation g ON (g.partition_no,g.prefix,g.generation,g.index_uuid)=
    (0,name.parts[1],CASE WHEN pg_input_is_valid(name.parts[2],'bigint') THEN name.parts[2]::bigint END,$2)
  JOIN dbos.workflow_writer_fence_domain restore ON restore.singleton
  WHERE g.state IN ('ready','active','retiring')
    AND NOT EXISTS (SELECT FROM search.discovery_copy c
      WHERE (c.prefix,c.generation,c.kind)=(g.prefix,g.generation,'schema:Book') AND NOT c.settled)
    AND NOT EXISTS (SELECT FROM search.identity_receiving_native_pending p WHERE p.physical_target=$1)
$$;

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

CREATE OR REPLACE FUNCTION search.mark_public_filter_repair_copy() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='DELETE' THEN
    IF OLD.kind='schema:Book' THEN
      -- Physical removal erases the keyed witness and invalidates older lane cuts.
      PERFORM search.advance_discovery_book_rank(OLD.prefix||'discovery-g'||OLD.generation,OLD.route/16,true);
    ELSE
      PERFORM search.advance_public_filter_repair_authority(OLD.prefix||'discovery-g'||OLD.generation,OLD.route/16);
    END IF;
  ELSIF NEW.kind<>'schema:Book' THEN
    PERFORM search.advance_public_filter_repair_authority(NEW.prefix||'discovery-g'||NEW.generation,NEW.route/16);
  ELSIF NOT NEW.settled THEN
    PERFORM search.advance_discovery_book_rank(NEW.prefix||'discovery-g'||NEW.generation,NEW.route/16,false);
  END IF;
  RETURN NULL;
END $$;

DROP INDEX search.discovery_book_rank_unproved_intent;
DROP FUNCTION search.book_rank_filter_excludes(jsonb);
