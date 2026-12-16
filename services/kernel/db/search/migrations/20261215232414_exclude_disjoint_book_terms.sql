-- migrate:up
-- A pending image can exclude an obligatory analyzed term. Two unrelated
-- six-bit positions track the last possible match on each existing lane.
CREATE FUNCTION search.book_rank_required_slot(demand jsonb) RETURNS integer
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $_$
  SELECT CASE WHEN jsonb_typeof($1->3)='number' AND ($1->>3) ~ '^(0|[1-9][0-9]{0,3})$'
    THEN CASE WHEN ($1->>3)::integer<4096 THEN ($1->>3)::integer END END
$_$;

CREATE FUNCTION search.book_rank_slots(value jsonb) RETURNS integer[]
    LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE
    AS $_$
DECLARE
  slots integer[];
  entries jsonb := value->'termSlots';
BEGIN
  IF search.book_rank_filter_excludes(value) THEN RETURN '{}'::integer[]; END IF;
  IF jsonb_typeof(entries) IS DISTINCT FROM 'array' THEN RETURN NULL; END IF;
  IF jsonb_array_length(entries) NOT BETWEEN 1 AND 16 OR
     jsonb_array_length(entries) <> search.book_rank_term_bound(value,0)+search.book_rank_term_bound(value,1)
    THEN RETURN NULL; END IF;
  SELECT array_agg(CASE WHEN jsonb_typeof(k)='number' AND k#>>'{}' ~ '^(0|[1-9][0-9]{0,3})$'
    THEN (k#>>'{}')::integer END) INTO slots FROM jsonb_array_elements(entries) k;
  IF array_position(slots,NULL) IS NOT NULL OR 4096<=ANY(slots) THEN RETURN NULL; END IF;
  RETURN slots;
END
$_$;

CREATE FUNCTION search.book_rank_slot_bounds(value jsonb) RETURNS int4range
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $_$
  SELECT CASE WHEN cardinality(s.keys)=0 THEN 'empty'::int4range
    ELSE (SELECT int4range(min(k),max(k),'[]') FROM unnest(s.keys) k) END
  FROM (SELECT search.book_rank_slots($1) AS keys OFFSET 0) s
$_$;

CREATE FUNCTION search.book_rank_slot_history(frontier bigint[], previous_tip bigint, through_tip bigint, prior jsonb, planned jsonb) RETURNS bigint[]
    LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE
    AS $_$
DECLARE
  older integer[] := search.book_rank_slots(prior);
  newer integer[] := search.book_rank_slots(planned);
  cells bigint[];
  k integer;
BEGIN
  IF older IS NULL OR newer IS NULL THEN RETURN array_fill(through_tip,ARRAY[128]); END IF;
  -- A gap can certify only transitions after the last unobserved tip.
  cells := CASE WHEN frontier[1]=previous_tip AND cardinality(frontier)=135
    THEN frontier[8:135] ELSE array_fill(previous_tip,ARRAY[128]) END;
  FOREACH k IN ARRAY older || newer LOOP
    cells[1+k/64] := through_tip;
    cells[65+k%64] := through_tip;
  END LOOP;
  RETURN cells;
END
$_$;

ALTER TABLE search.public_filter_repair_authority DROP CONSTRAINT public_filter_repair_authority_book_rank_term_frontier_check,
  ADD CONSTRAINT public_filter_repair_authority_book_rank_term_frontier_check CHECK ((cardinality(book_rank_term_frontier) = ANY (ARRAY[0, 7, 135])));

CREATE OR REPLACE FUNCTION search.record_discovery_book_rank(target text, home integer, previous_filter jsonb, planned_filter jsonb) RETURNS bigint
    LANGUAGE sql
    AS $_$
  INSERT INTO search.public_filter_repair_authority AS a
    (physical_target,lane,revision,book_rank_tip,book_rank_history,book_rank_term_history,book_rank_term_frontier)
  VALUES ($1,$2%4,1,1,ARRAY[ROW(0,1,
    search.book_rank_keyword_bounds($3),search.book_rank_word_bounds($3),
    search.book_rank_keyword_bounds($4),search.book_rank_word_bounds($4))::search.book_rank_transition],
    ARRAY[search.book_rank_term_capacity($3,$4,0)+8192*search.book_rank_term_capacity($3,$4,1)],
    array_fill(1::bigint,ARRAY[135]))
  ON CONFLICT (physical_target,lane) DO UPDATE SET
    revision=a.revision+1,book_rank_tip=a.revision+1,
    book_rank_term_frontier=ARRAY[a.revision+1,
      CASE WHEN excluded.book_rank_term_history[1]%8192>=1 THEN a.revision+1
           WHEN a.book_rank_term_frontier[1]=a.book_rank_tip THEN a.book_rank_term_frontier[2] ELSE a.book_rank_tip END,
      CASE WHEN excluded.book_rank_term_history[1]/8192>=1 THEN a.revision+1
           WHEN a.book_rank_term_frontier[1]=a.book_rank_tip THEN a.book_rank_term_frontier[3] ELSE a.book_rank_tip END,
      CASE WHEN excluded.book_rank_term_history[1]%8192>=2 THEN a.revision+1
           WHEN a.book_rank_term_frontier[1]=a.book_rank_tip THEN a.book_rank_term_frontier[4] ELSE a.book_rank_tip END,
      CASE WHEN excluded.book_rank_term_history[1]/8192>=2 THEN a.revision+1
           WHEN a.book_rank_term_frontier[1]=a.book_rank_tip THEN a.book_rank_term_frontier[5] ELSE a.book_rank_tip END,
      CASE WHEN excluded.book_rank_term_history[1]%8192>=4 THEN a.revision+1
           WHEN a.book_rank_term_frontier[1]=a.book_rank_tip THEN a.book_rank_term_frontier[6] ELSE a.book_rank_tip END,
      CASE WHEN excluded.book_rank_term_history[1]/8192>=4 THEN a.revision+1
           WHEN a.book_rank_term_frontier[1]=a.book_rank_tip THEN a.book_rank_term_frontier[7] ELSE a.book_rank_tip END]
      ||search.book_rank_slot_history(a.book_rank_term_frontier,a.book_rank_tip,a.revision+1,$3,$4),
    book_rank_term_history=excluded.book_rank_term_history||a.book_rank_term_history[1:3],
    book_rank_history=ARRAY[ROW(a.book_rank_tip,a.revision+1,
      (excluded.book_rank_history[1]).previous_keywords,(excluded.book_rank_history[1]).previous_words,
      (excluded.book_rank_history[1]).planned_keywords,(excluded.book_rank_history[1]).planned_words
    )::search.book_rank_transition]||a.book_rank_history[1:3]
  RETURNING book_rank_tip
$_$;

CREATE OR REPLACE FUNCTION search.book_rank_term_demand_valid(demand jsonb, request_capture text) RETURNS boolean
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $_$
  SELECT CASE WHEN jsonb_typeof($1)='array' AND $1->4 IS NULL
    AND ($1->3 IS NULL OR search.book_rank_required_slot($1) IS NOT NULL)
    AND jsonb_typeof($1->0)='number' AND ($1->>0) ~ '^(0|[1-9][0-9]{0,3})$'
    AND jsonb_typeof($1->1)='number' AND ($1->>1) ~ '^(0|[1-9][0-9]{0,3})$'
    AND $1->>2=encode(sha256(convert_to($2,'UTF8')),'hex')
  THEN ($1->>0)::integer+($1->>1)::integer BETWEEN 1 AND 4096 ELSE false END
$_$;

CREATE OR REPLACE FUNCTION search.book_rank_pending_candidates(prefix text, generation bigint, keywords search.book_rank_keyword_multirange, words numrange, terms jsonb) RETURNS TABLE(previous_filter jsonb, planned_filter jsonb)
    LANGUAGE sql STABLE ROWS 3
    SET enable_seqscan TO 'off'
    SET enable_bitmapscan TO 'off'
    AS $_$
WITH bounded(prior,planned) AS MATERIALIZED (
  SELECT c.book_rank_previous_filter,c.book_rank_filter
  FROM search.discovery_copy c
  WHERE (c.prefix,c.generation,c.kind)=($1,$2,'schema:Book')
    AND NOT c.settled
    AND NOT (search.book_rank_filter_excludes(c.book_rank_previous_filter) AND search.book_rank_filter_excludes(c.book_rank_filter))
    AND range_merge(search.book_rank_keyword_bounds(c.book_rank_previous_filter),search.book_rank_keyword_bounds(c.book_rank_filter)) && $3
    AND range_merge(search.book_rank_word_bounds(c.book_rank_previous_filter),search.book_rank_word_bounds(c.book_rank_filter)) && $4
    AND search.book_rank_term_capacity(c.book_rank_previous_filter,c.book_rank_filter,0)>=coalesce(($5->>0)::integer,0)
    AND search.book_rank_term_capacity(c.book_rank_previous_filter,c.book_rank_filter,1)>=coalesce(($5->>1)::integer,0)
    AND range_merge(search.book_rank_slot_bounds(c.book_rank_previous_filter),search.book_rank_slot_bounds(c.book_rank_filter))
      && int4range(search.book_rank_required_slot($5),search.book_rank_required_slot($5),'[]')
  LIMIT 3
)
SELECT prior,planned FROM bounded
-- Preserve the overflow witness. Check the two images individually only
-- inside the fixed budget, never as a population filter below the limit.
WHERE (SELECT count(*) FROM bounded)=3 OR search.book_rank_required_slot($5) IS NULL
  OR (search.book_rank_required_slot($5)=ANY(search.book_rank_slots(prior))
      OR search.book_rank_required_slot($5)=ANY(search.book_rank_slots(planned))) IS NOT FALSE
$_$;

CREATE OR REPLACE FUNCTION search.book_rank_term_run_excludes(frontier bigint[], opening bigint, closing bigint, demand jsonb) RETURNS boolean
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    AS $_$
  SELECT $1[1]=$3 AND (EXISTS (
    SELECT FROM (VALUES (0,1,2),(1,1,3),(0,2,4),(1,2,5),(0,4,6),(1,4,7)) AS term(axis,minimum,cell)
    WHERE ($4->>term.axis)::integer>=term.minimum AND $1[term.cell] BETWEEN 0 AND $2
  ) OR (cardinality($1)=135 AND (
    $1[8+search.book_rank_required_slot($4)/64] BETWEEN 0 AND $2 OR
    $1[72+search.book_rank_required_slot($4)%64] BETWEEN 0 AND $2
  ) IS TRUE))
$_$;

DROP INDEX search.discovery_book_rank_unproved_intent;
CREATE INDEX discovery_book_rank_unproved_intent ON search.discovery_copy USING gist (prefix, generation, range_merge(search.book_rank_keyword_bounds(book_rank_previous_filter), search.book_rank_keyword_bounds(book_rank_filter)), range_merge(search.book_rank_word_bounds(book_rank_previous_filter), search.book_rank_word_bounds(book_rank_filter)), search.book_rank_term_capacity(book_rank_previous_filter, book_rank_filter, 0), search.book_rank_term_capacity(book_rank_previous_filter, book_rank_filter, 1), range_merge(search.book_rank_slot_bounds(book_rank_previous_filter), search.book_rank_slot_bounds(book_rank_filter))) WHERE ((kind = 'schema:Book'::text) AND (NOT settled) AND (NOT (search.book_rank_filter_excludes(book_rank_previous_filter) AND search.book_rank_filter_excludes(book_rank_filter))));

-- migrate:down
DROP INDEX search.discovery_book_rank_unproved_intent;
CREATE INDEX discovery_book_rank_unproved_intent ON search.discovery_copy USING gist (prefix, generation, range_merge(search.book_rank_keyword_bounds(book_rank_previous_filter), search.book_rank_keyword_bounds(book_rank_filter)), range_merge(search.book_rank_word_bounds(book_rank_previous_filter), search.book_rank_word_bounds(book_rank_filter)), search.book_rank_term_capacity(book_rank_previous_filter, book_rank_filter, 0), search.book_rank_term_capacity(book_rank_previous_filter, book_rank_filter, 1)) WHERE ((kind = 'schema:Book'::text) AND (NOT settled) AND (NOT (search.book_rank_filter_excludes(book_rank_previous_filter) AND search.book_rank_filter_excludes(book_rank_filter))));

CREATE OR REPLACE FUNCTION search.record_discovery_book_rank(target text, home integer, previous_filter jsonb, planned_filter jsonb) RETURNS bigint
    LANGUAGE sql
    AS $_$
  INSERT INTO search.public_filter_repair_authority AS a
    (physical_target,lane,revision,book_rank_tip,book_rank_history,book_rank_term_history,book_rank_term_frontier)
  VALUES ($1,$2%4,1,1,ARRAY[ROW(0,1,
    search.book_rank_keyword_bounds($3),search.book_rank_word_bounds($3),
    search.book_rank_keyword_bounds($4),search.book_rank_word_bounds($4))::search.book_rank_transition],
    ARRAY[search.book_rank_term_capacity($3,$4,0)+8192*search.book_rank_term_capacity($3,$4,1)],
    ARRAY[1,1,1,1,1,1,1]::bigint[])
  ON CONFLICT (physical_target,lane) DO UPDATE SET
    revision=a.revision+1,book_rank_tip=a.revision+1,
    book_rank_term_frontier=ARRAY[a.revision+1,
      CASE WHEN excluded.book_rank_term_history[1]%8192>=1 THEN a.revision+1
           WHEN a.book_rank_term_frontier[1]=a.book_rank_tip THEN a.book_rank_term_frontier[2] ELSE a.book_rank_tip END,
      CASE WHEN excluded.book_rank_term_history[1]/8192>=1 THEN a.revision+1
           WHEN a.book_rank_term_frontier[1]=a.book_rank_tip THEN a.book_rank_term_frontier[3] ELSE a.book_rank_tip END,
      CASE WHEN excluded.book_rank_term_history[1]%8192>=2 THEN a.revision+1
           WHEN a.book_rank_term_frontier[1]=a.book_rank_tip THEN a.book_rank_term_frontier[4] ELSE a.book_rank_tip END,
      CASE WHEN excluded.book_rank_term_history[1]/8192>=2 THEN a.revision+1
           WHEN a.book_rank_term_frontier[1]=a.book_rank_tip THEN a.book_rank_term_frontier[5] ELSE a.book_rank_tip END,
      CASE WHEN excluded.book_rank_term_history[1]%8192>=4 THEN a.revision+1
           WHEN a.book_rank_term_frontier[1]=a.book_rank_tip THEN a.book_rank_term_frontier[6] ELSE a.book_rank_tip END,
      CASE WHEN excluded.book_rank_term_history[1]/8192>=4 THEN a.revision+1
           WHEN a.book_rank_term_frontier[1]=a.book_rank_tip THEN a.book_rank_term_frontier[7] ELSE a.book_rank_tip END],
    book_rank_term_history=excluded.book_rank_term_history||a.book_rank_term_history[1:3],
    book_rank_history=ARRAY[ROW(a.book_rank_tip,a.revision+1,
      (excluded.book_rank_history[1]).previous_keywords,(excluded.book_rank_history[1]).previous_words,
      (excluded.book_rank_history[1]).planned_keywords,(excluded.book_rank_history[1]).planned_words
    )::search.book_rank_transition]||a.book_rank_history[1:3]
  RETURNING book_rank_tip
$_$;

CREATE OR REPLACE FUNCTION search.book_rank_term_demand_valid(demand jsonb, request_capture text) RETURNS boolean
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $_$
  SELECT CASE WHEN jsonb_typeof($1)='array' AND $1->3 IS NULL
    AND jsonb_typeof($1->0)='number' AND ($1->>0) ~ '^(0|[1-9][0-9]{0,3})$'
    AND jsonb_typeof($1->1)='number' AND ($1->>1) ~ '^(0|[1-9][0-9]{0,3})$'
    AND $1->>2=encode(sha256(convert_to($2,'UTF8')),'hex')
  THEN ($1->>0)::integer+($1->>1)::integer BETWEEN 1 AND 4096 ELSE false END
$_$;

CREATE OR REPLACE FUNCTION search.book_rank_pending_candidates(prefix text, generation bigint, keywords search.book_rank_keyword_multirange, words numrange, terms jsonb) RETURNS TABLE(previous_filter jsonb, planned_filter jsonb)
    LANGUAGE sql STABLE ROWS 3
    SET enable_seqscan TO 'off'
    SET enable_bitmapscan TO 'off'
    AS $_$
SELECT c.book_rank_previous_filter,c.book_rank_filter
FROM search.discovery_copy c
WHERE (c.prefix,c.generation,c.kind)=($1,$2,'schema:Book')
  AND NOT c.settled
  AND NOT (search.book_rank_filter_excludes(c.book_rank_previous_filter) AND search.book_rank_filter_excludes(c.book_rank_filter))
  AND range_merge(search.book_rank_keyword_bounds(c.book_rank_previous_filter),search.book_rank_keyword_bounds(c.book_rank_filter)) && $3
  AND range_merge(search.book_rank_word_bounds(c.book_rank_previous_filter),search.book_rank_word_bounds(c.book_rank_filter)) && $4
  AND search.book_rank_term_capacity(c.book_rank_previous_filter,c.book_rank_filter,0)>=coalesce(($5->>0)::integer,0)
  AND search.book_rank_term_capacity(c.book_rank_previous_filter,c.book_rank_filter,1)>=coalesce(($5->>1)::integer,0)
LIMIT 3
$_$;

CREATE OR REPLACE FUNCTION search.book_rank_term_run_excludes(frontier bigint[], opening bigint, closing bigint, demand jsonb) RETURNS boolean
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    AS $_$
  SELECT $1[1]=$3 AND EXISTS (
    SELECT FROM (VALUES (0,1,2),(1,1,3),(0,2,4),(1,2,5),(0,4,6),(1,4,7)) AS term(axis,minimum,cell)
    WHERE ($4->>term.axis)::integer>=term.minimum AND $1[term.cell] BETWEEN 0 AND $2
  )
$_$;

UPDATE search.public_filter_repair_authority SET book_rank_term_frontier=book_rank_term_frontier[1:7] WHERE cardinality(book_rank_term_frontier)>7;
ALTER TABLE search.public_filter_repair_authority DROP CONSTRAINT public_filter_repair_authority_book_rank_term_frontier_check,
  ADD CONSTRAINT public_filter_repair_authority_book_rank_term_frontier_check CHECK ((cardinality(book_rank_term_frontier) = ANY (ARRAY[0, 7])));

DROP FUNCTION search.book_rank_slot_history(bigint[], bigint, bigint, jsonb, jsonb);
DROP FUNCTION search.book_rank_slot_bounds(jsonb);
DROP FUNCTION search.book_rank_slots(jsonb);
DROP FUNCTION search.book_rank_required_slot(jsonb);
