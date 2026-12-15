-- migrate:up
-- The caller checks demand against the original capture and pins each lane's
-- floor and terminal tip. Only that certified segment can outlive its four
-- detailed transitions. Each cell records the last possible supplier of a
-- required term count in the previous or planned image.
CREATE FUNCTION search.book_rank_term_run_excludes(frontier bigint[], opening bigint, closing bigint, demand jsonb) RETURNS boolean
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    AS $_$
  SELECT $1[1]=$3 AND EXISTS (
    SELECT FROM (VALUES (0,1,2),(1,1,3),(0,2,4),(1,2,5),(0,4,6),(1,4,7)) AS term(axis,minimum,cell)
    WHERE ($4->>term.axis)::integer>=term.minimum AND $1[term.cell] BETWEEN 0 AND $2
  )
$_$;

CREATE OR REPLACE FUNCTION search.discovery_book_pit_open_excludes(target text, consumer text, original jsonb, terminal jsonb, request_capture text, request_bootstrap uuid DEFAULT NULL::uuid) RETURNS boolean
    LANGUAGE sql STABLE
    AS $_$
WITH comparable AS MATERIALIZED (
  SELECT CASE WHEN $5::text IS NULL THEN search.book_rank_registered_predicate($2)
    ELSE coalesce((SELECT b.book_rank_predicate FROM semantic.public_filter_bootstrap b
      WHERE (b.partition_no,b.bootstrap,b.book_request_capture)=(0,$6,$5)),
      (SELECT shape.rank_predicate FROM semantic.discovery_book_view_shape($5, true) shape)) END AS predicate
  WHERE ($3->'demand') IS NOT DISTINCT FROM ($4->'demand')
    AND ($3->'demand' IS NULL OR search.book_rank_term_demand_valid($3->'demand',$5))
    AND $3->>'allocation'=$4->>'allocation' AND $3->>'lineage'=$4->>'lineage'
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
      AND (search.book_rank_term_run_excludes(a.book_rank_term_frontier,l.since,l.through,$3->'demand')
        OR (SELECT min(e.previous_tip)=l.since AND max(e.tip)=l.through
        AND bool_and((e.next_from IS NULL OR e.tip=e.next_from) AND e.previous_tip<e.tip
          AND (((NOT (e.previous_keywords && o.keywords AND e.previous_words && o.words)) IS TRUE
            AND (NOT (e.planned_keywords && o.keywords AND e.planned_words && o.words)) IS TRUE)
            OR (e.capacity%8192<($3#>>'{demand,0}')::integer OR e.capacity/8192<($3#>>'{demand,1}')::integer) IS TRUE))
        FROM (
          SELECT h.*,a.book_rank_term_history[h.ordinality] AS capacity,lag(h.previous_tip) OVER (ORDER BY h.tip DESC) AS next_from
          FROM unnest(a.book_rank_history) WITH ORDINALITY h WHERE h.tip>l.since
        ) e) IS TRUE)
    )) IS NOT TRUE
  )
)
$_$;

-- migrate:down
CREATE OR REPLACE FUNCTION search.discovery_book_pit_open_excludes(target text, consumer text, original jsonb, terminal jsonb, request_capture text, request_bootstrap uuid DEFAULT NULL::uuid) RETURNS boolean
    LANGUAGE sql STABLE
    AS $_$
WITH comparable AS MATERIALIZED (
  SELECT CASE WHEN $5::text IS NULL THEN search.book_rank_registered_predicate($2)
    ELSE coalesce((SELECT b.book_rank_predicate FROM semantic.public_filter_bootstrap b
      WHERE (b.partition_no,b.bootstrap,b.book_request_capture)=(0,$6,$5)),
      (SELECT shape.rank_predicate FROM semantic.discovery_book_view_shape($5, true) shape)) END AS predicate
  WHERE ($3->'demand') IS NOT DISTINCT FROM ($4->'demand')
    AND ($3->'demand' IS NULL OR search.book_rank_term_demand_valid($3->'demand',$5))
    AND $3->>'allocation'=$4->>'allocation' AND $3->>'lineage'=$4->>'lineage'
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
          AND (((NOT (e.previous_keywords && o.keywords AND e.previous_words && o.words)) IS TRUE
            AND (NOT (e.planned_keywords && o.keywords AND e.planned_words && o.words)) IS TRUE)
            OR (e.capacity%8192<($3#>>'{demand,0}')::integer OR e.capacity/8192<($3#>>'{demand,1}')::integer) IS TRUE))
        FROM (
          SELECT h.*,a.book_rank_term_history[h.ordinality] AS capacity,lag(h.previous_tip) OVER (ORDER BY h.tip DESC) AS next_from
          FROM unnest(a.book_rank_history) WITH ORDINALITY h WHERE h.tip>l.since
        ) e) IS TRUE
    )) IS NOT TRUE
  )
)
$_$;

DROP FUNCTION search.book_rank_term_run_excludes(bigint[], bigint, bigint, jsonb);
