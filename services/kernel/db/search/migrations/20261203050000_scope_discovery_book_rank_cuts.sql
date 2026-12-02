-- migrate:up
ALTER TABLE search.public_filter_repair_authority
  ADD COLUMN book_rank_tip bigint NOT NULL DEFAULT 0;

-- Retained cuts use the shared revision coordinate. Seed the Book watermark
-- from that coordinate before allowing either reader to move forwards.
UPDATE search.public_filter_repair_authority SET book_rank_tip=revision
WHERE physical_target ~ 'discovery-g[1-9][0-9]*$';

ALTER TABLE search.public_filter_repair_authority
  ADD CONSTRAINT public_filter_repair_authority_book_rank_tip_check CHECK (
    book_rank_tip BETWEEN book_rank_floor AND revision
  );

DROP INDEX search.discovery_copy_unsettled;
CREATE INDEX discovery_copy_unsettled ON search.discovery_copy
  (prefix,generation,kind) WHERE NOT settled;

-- Count the Book event on the existing authority update, using its coordinate
-- for the Book watermark, retained stamp and floor.
CREATE FUNCTION search.advance_discovery_book_rank(target text, home integer, loses_history boolean)
RETURNS bigint LANGUAGE sql AS $$
  INSERT INTO search.public_filter_repair_authority AS a
    (physical_target,lane,revision,book_rank_tip,book_rank_floor)
  VALUES ($1,$2%4,1,1,CASE WHEN $3 THEN 1 ELSE 0 END)
  ON CONFLICT (physical_target,lane) DO UPDATE SET
    revision=a.revision+1,book_rank_tip=a.revision+1,
    book_rank_floor=CASE WHEN $3 THEN a.revision+1 ELSE a.book_rank_floor END
  RETURNING book_rank_tip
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

-- A generic receipt carries no Discovery kind. Keep a floor even if its
-- whole lifetime falls between cut reads. Subject receiving has a separate target.
CREATE FUNCTION search.mark_discovery_book_rank_unknown_writer() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP<>'INSERT' AND OLD.physical_target ~ 'discovery-g[1-9][0-9]*$' THEN
    PERFORM search.advance_discovery_book_rank(OLD.physical_target,OLD.partition_no,true);
  END IF;
  IF TG_OP<>'DELETE' AND NEW.physical_target ~ 'discovery-g[1-9][0-9]*$'
    AND (TG_OP='INSERT' OR (OLD.physical_target,OLD.partition_no) IS DISTINCT FROM
                          (NEW.physical_target,NEW.partition_no)) THEN
    PERFORM search.advance_discovery_book_rank(NEW.physical_target,NEW.partition_no,true);
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER discovery_book_rank_unknown_writer
  AFTER INSERT OR UPDATE OR DELETE ON search.identity_receiving_native_pending
  FOR EACH ROW EXECUTE FUNCTION search.mark_discovery_book_rank_unknown_writer();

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

-- migrate:down
CREATE OR REPLACE FUNCTION search.discovery_book_rank_copy_cut(target text,index_uuid text)
RETURNS jsonb LANGUAGE sql STABLE AS $$
  WITH name(parts) AS (SELECT regexp_match($1,'^(.+)discovery-g([1-9][0-9]*)$'))
  SELECT jsonb_build_object(
    'allocation',g.incarnation::text,
    'lineage',core.subject_retention_store_v1()||'/'||restore.restore_generation::text,
    'lanes',(
      SELECT jsonb_agg(coalesce(a.revision,0)::text ORDER BY lane.number)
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
    AND NOT search.discovery_replacement_physical_pending(g.prefix,g.generation,$1)
$$;

DROP TRIGGER discovery_book_rank_unknown_writer ON search.identity_receiving_native_pending;
DROP FUNCTION search.mark_discovery_book_rank_unknown_writer();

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
    INSERT INTO search.public_filter_repair_authority AS a(physical_target,lane,revision)
    VALUES (NEW.prefix||'discovery-g'||NEW.generation, (NEW.route/16)%4, 1)
    ON CONFLICT (physical_target,lane) DO UPDATE SET revision=a.revision+1
    RETURNING revision INTO NEW.book_rank_revision;
  END IF;
  RETURN NEW;
END $$;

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

DROP FUNCTION search.advance_discovery_book_rank(text,integer,boolean);
ALTER TABLE search.public_filter_repair_authority DROP COLUMN book_rank_tip;
DROP INDEX search.discovery_copy_unsettled;
CREATE INDEX discovery_copy_unsettled ON search.discovery_copy (prefix,generation) WHERE NOT settled;
