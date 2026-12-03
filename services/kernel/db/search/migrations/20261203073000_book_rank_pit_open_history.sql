-- migrate:up
CREATE TYPE search.book_rank_transition AS (
  previous_tip bigint,
  tip bigint,
  previous_keywords search.book_rank_keyword_range,
  previous_words numrange,
  planned_keywords search.book_rank_keyword_range,
  planned_words numrange
);

ALTER TABLE search.public_filter_repair_authority
  ADD COLUMN book_rank_history search.book_rank_transition[] NOT NULL DEFAULT '{}',
  ADD CONSTRAINT public_filter_repair_authority_book_rank_history_check
    CHECK (cardinality(book_rank_history)<=4);

-- Book tips use the general repair revision, with gaps for other writers.
-- Preserve the actual predecessor in the same write that advances the lane.
CREATE FUNCTION search.record_discovery_book_rank(target text, home integer, previous_filter jsonb, planned_filter jsonb)
RETURNS bigint LANGUAGE sql AS $$
  INSERT INTO search.public_filter_repair_authority AS a
    (physical_target,lane,revision,book_rank_tip,book_rank_history)
  VALUES ($1,$2%4,1,1,ARRAY[ROW(0,1,
    search.book_rank_keyword_bounds($3),search.book_rank_word_bounds($3),
    search.book_rank_keyword_bounds($4),search.book_rank_word_bounds($4))::search.book_rank_transition])
  ON CONFLICT (physical_target,lane) DO UPDATE SET
    revision=a.revision+1,book_rank_tip=a.revision+1,
    book_rank_history=ARRAY[ROW(a.book_rank_tip,a.revision+1,
      (excluded.book_rank_history[1]).previous_keywords,(excluded.book_rank_history[1]).previous_words,
      (excluded.book_rank_history[1]).planned_keywords,(excluded.book_rank_history[1]).planned_words
    )::search.book_rank_transition]||a.book_rank_history[1:3]
  RETURNING book_rank_tip
$$;

-- Only retention with two independently qualified cuts may use this proof.
-- An opaque advance, expired window or unrecorded transition leaves a gap.
CREATE FUNCTION search.discovery_book_pit_open_excludes(target text,consumer text,original jsonb,terminal jsonb)
RETURNS boolean LANGUAGE sql STABLE AS $$
WITH comparable AS MATERIALIZED (
  SELECT search.book_rank_registered_predicate($2) AS predicate
  WHERE $3->>'allocation'=$4->>'allocation' AND $3->>'lineage'=$4->>'lineage'
    AND jsonb_array_length($3->'lanes')=4 AND jsonb_array_length($4->'lanes')=4
), operands AS MATERIALIZED (
  SELECT (SELECT range_agg(search.book_rank_keyword_range(tag::uuid,tag::uuid,'[]'))
      FROM jsonb_array_elements_text(c.predicate->'keywords') tag) AS keywords,
    CASE WHEN (w.lo<=w.hi) IS NOT FALSE THEN numrange(w.lo,w.hi,'[]') ELSE numrange(NULL,NULL) END AS words
  FROM comparable c CROSS JOIN LATERAL (
    SELECT CASE WHEN jsonb_typeof(c.predicate#>'{wordCount,gte}')='number'
      THEN (c.predicate#>>'{wordCount,gte}')::numeric END AS lo,
      CASE WHEN jsonb_typeof(c.predicate#>'{wordCount,lte}')='number'
      THEN (c.predicate#>>'{wordCount,lte}')::numeric END AS hi
  ) w WHERE c.predicate IS NOT NULL
), lanes AS MATERIALIZED (
  SELECT lane.number,
    CASE WHEN pg_input_is_valid($3->'lanes'->>lane.number,'bigint')
      THEN ($3->'lanes'->>lane.number)::bigint END AS since,
    CASE WHEN pg_input_is_valid($4->'lanes'->>lane.number,'bigint')
      THEN ($4->'lanes'->>lane.number)::bigint END AS through
  FROM generate_series(0,3) lane(number)
)
SELECT EXISTS (
  SELECT FROM operands o WHERE o.keywords IS NOT NULL AND NOT EXISTS (
    SELECT FROM lanes l
    LEFT JOIN search.public_filter_repair_authority a ON (a.physical_target,a.lane)=($1,l.number)
    WHERE (l.since=l.through OR (
      a.book_rank_tip=l.through AND l.since>=a.book_rank_floor AND l.since<l.through
      AND (SELECT min(e.previous_tip)=l.since AND max(e.tip)=l.through
        AND bool_and((e.next_from IS NULL OR e.tip=e.next_from) AND e.previous_tip<e.tip
          AND (NOT (e.previous_keywords && o.keywords AND e.previous_words && o.words)) IS TRUE
          AND (NOT (e.planned_keywords && o.keywords AND e.planned_words && o.words)) IS TRUE)
        FROM (
          SELECT h.*,lag(h.previous_tip) OVER (ORDER BY h.tip DESC) AS next_from
          FROM unnest(a.book_rank_history) h WHERE h.tip>l.since
        ) e) IS TRUE
    )) IS NOT TRUE
  )
)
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
    IF TG_OP='UPDATE' AND NOT OLD.settled AND OLD.position=NEW.position AND OLD.deleted=NEW.deleted
      AND OLD.book_rank_filter=NEW.book_rank_filter
      AND search.book_rank_filter_excludes(OLD.book_rank_previous_filter)
      AND search.book_rank_filter_excludes(NEW.book_rank_filter) THEN
      PERFORM search.advance_public_filter_repair_authority(
        NEW.prefix||'discovery-g'||NEW.generation,NEW.route/16);
    ELSIF TG_OP='UPDATE' AND NOT OLD.settled AND OLD.position=NEW.position AND OLD.deleted=NEW.deleted
      AND OLD.book_rank_filter IS NOT DISTINCT FROM NEW.book_rank_filter THEN
      NEW.book_rank_revision := search.record_discovery_book_rank(
        NEW.prefix||'discovery-g'||NEW.generation,NEW.route/16,OLD.book_rank_previous_filter,NEW.book_rank_filter);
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
    PERFORM search.record_discovery_book_rank(NEW.prefix||'discovery-g'||NEW.generation,NEW.route/16,
      NEW.book_rank_previous_filter,NEW.book_rank_filter);
  END IF;
  RETURN NULL;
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

DROP FUNCTION search.discovery_book_pit_open_excludes(text,text,jsonb,jsonb);
DROP FUNCTION search.record_discovery_book_rank(text,integer,jsonb,jsonb);
ALTER TABLE search.public_filter_repair_authority DROP COLUMN book_rank_history;
DROP TYPE search.book_rank_transition;
