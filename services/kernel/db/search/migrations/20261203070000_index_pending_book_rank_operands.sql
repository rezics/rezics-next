-- migrate:up
CREATE TYPE search.book_rank_keyword_range AS RANGE (
  subtype = uuid, multirange_type_name = search.book_rank_keyword_multirange
);

-- Bounding intervals never exclude an unknown dimension. The native format
-- writes empty arrays only when that indexed dimension has no possible values.
CREATE FUNCTION search.book_rank_keyword_bounds(value jsonb) RETURNS search.book_rank_keyword_range
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
SELECT CASE
  WHEN search.book_rank_filter_excludes(value) THEN 'empty'::search.book_rank_keyword_range
  WHEN jsonb_typeof(value->'keywords')='array' THEN (
    SELECT CASE WHEN count(*) BETWEEN 1 AND 128
        AND bool_and(jsonb_typeof(tag)='string' AND tag#>>'{}' ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$')
      THEN search.book_rank_keyword_range(min((tag#>>'{}') COLLATE "C")::uuid,max((tag#>>'{}') COLLATE "C")::uuid,'[]')
      ELSE search.book_rank_keyword_range(NULL,NULL)
    END FROM jsonb_array_elements(value->'keywords') tag
  )
  ELSE search.book_rank_keyword_range(NULL,NULL)
END
$$;

CREATE FUNCTION search.book_rank_word_bounds(value jsonb) RETURNS numrange
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
SELECT CASE
  WHEN search.book_rank_filter_excludes(value) THEN 'empty'::numrange
  WHEN jsonb_typeof(value->'wordCount')='array'
    AND jsonb_typeof(value#>'{wordCount,0}')='number' AND jsonb_typeof(value#>'{wordCount,1}')='number'
    AND value#>'{wordCount,2}' IS NULL AND value#>'{wordCount,0}'<=value#>'{wordCount,1}'
  THEN numrange((value#>>'{wordCount,0}')::numeric,(value#>>'{wordCount,1}')::numeric,'[]')
  ELSE numrange(NULL,NULL)
END
$$;

-- The prefix remains usable by the strict existence check. This replaces its
-- one partial index entry per unproved row rather than adding a posting per tag.
DROP INDEX search.discovery_book_rank_unproved_intent;
CREATE INDEX discovery_book_rank_unproved_intent ON search.discovery_copy USING gist (
  prefix,generation,
  range_merge(search.book_rank_keyword_bounds(book_rank_previous_filter),search.book_rank_keyword_bounds(book_rank_filter)),
  range_merge(search.book_rank_word_bounds(book_rank_previous_filter),search.book_rank_word_bounds(book_rank_filter))
)
WHERE kind='schema:Book' AND NOT settled
  AND NOT (search.book_rank_filter_excludes(book_rank_previous_filter) AND search.book_rank_filter_excludes(book_rank_filter));

-- The index scan can stop at the third candidate. A bitmap would collect
-- all matching identifiers before LIMIT even when a single row can block.
CREATE FUNCTION search.book_rank_pending_candidates(prefix text,generation bigint,
  keywords search.book_rank_keyword_multirange,words numrange)
RETURNS TABLE(previous_filter jsonb,planned_filter jsonb)
LANGUAGE sql STABLE ROWS 3 SET enable_seqscan=off SET enable_bitmapscan=off AS $$
SELECT c.book_rank_previous_filter,c.book_rank_filter
FROM search.discovery_copy c
WHERE (c.prefix,c.generation,c.kind)=($1,$2,'schema:Book')
  AND NOT c.settled
  AND NOT (search.book_rank_filter_excludes(c.book_rank_previous_filter) AND search.book_rank_filter_excludes(c.book_rank_filter))
  AND range_merge(search.book_rank_keyword_bounds(c.book_rank_previous_filter),search.book_rank_keyword_bounds(c.book_rank_filter)) && $3
  AND range_merge(search.book_rank_word_bounds(c.book_rank_previous_filter),search.book_rank_word_bounds(c.book_rank_filter)) && $4
LIMIT 3
$$;

CREATE OR REPLACE FUNCTION search.discovery_book_rank_registered_cut(target text, index_uuid text, consumer text) RETURNS jsonb
LANGUAGE sql STABLE AS $$
WITH name(parts) AS (SELECT regexp_match($1,'^(.+)discovery-g([1-9][0-9]*)$')),
allocation AS MATERIALIZED (
  SELECT g.prefix,g.generation,g.incarnation,
    core.subject_retention_store_v1()||'/'||restore.restore_generation::text||'/book-facets-v1' AS lineage
  FROM name
  JOIN search.discovery_generation g ON (g.partition_no,g.prefix,g.generation,g.index_uuid)=
    (0,name.parts[1],CASE WHEN pg_input_is_valid(name.parts[2],'bigint') THEN name.parts[2]::bigint END,$2)
  JOIN dbos.workflow_writer_fence_domain restore ON restore.singleton
  WHERE g.state IN ('ready','active','retiring')
    AND NOT EXISTS (SELECT FROM search.identity_receiving_native_pending p WHERE p.physical_target=$1)
), scope AS MATERIALIZED (
  SELECT a.prefix,a.generation,search.book_rank_registered_predicate($3) AS predicate
  FROM allocation a WHERE EXISTS (
    SELECT FROM search.discovery_copy c WHERE (c.prefix,c.generation,c.kind)=(a.prefix,a.generation,'schema:Book')
      AND NOT c.settled AND NOT (search.book_rank_filter_excludes(c.book_rank_previous_filter)
        AND search.book_rank_filter_excludes(c.book_rank_filter))
  )
), operands AS MATERIALIZED (
  SELECT s.*,
    (SELECT range_agg(search.book_rank_keyword_range(tag::uuid,tag::uuid,'[]'))
      FROM jsonb_array_elements_text(s.predicate->'keywords') tag) AS keywords,
    CASE WHEN (w.lo<=w.hi) IS NOT FALSE THEN numrange(w.lo,w.hi,'[]') ELSE numrange(NULL,NULL) END AS words
  FROM scope s CROSS JOIN LATERAL (
    SELECT CASE WHEN jsonb_typeof(s.predicate#>'{wordCount,gte}')='number'
      THEN (s.predicate#>>'{wordCount,gte}')::numeric END AS lo,
      CASE WHEN jsonb_typeof(s.predicate#>'{wordCount,lte}')='number'
      THEN (s.predicate#>>'{wordCount,lte}')::numeric END AS hi
  ) w WHERE s.predicate IS NOT NULL
), candidates AS MATERIALIZED (
  SELECT c.* FROM operands s
  CROSS JOIN LATERAL search.book_rank_pending_candidates(s.prefix,s.generation,s.keywords,s.words) c
  WHERE s.keywords IS NOT NULL
), classifiable AS MATERIALIZED (
  SELECT predicate FROM operands
  WHERE keywords IS NOT NULL AND (SELECT count(*) FROM candidates)<=2
)
SELECT jsonb_build_object('allocation',a.incarnation::text,'lineage',a.lineage,'lanes',(
    SELECT jsonb_agg(coalesce(l.book_rank_tip,0)::text ORDER BY lane.number)
    FROM generate_series(0,3) lane(number)
    LEFT JOIN search.public_filter_repair_authority l ON (l.physical_target,l.lane)=($1,lane.number)
  )) || CASE WHEN s.prefix IS NOT NULL THEN '{"scope":true}'::jsonb ELSE '{}'::jsonb END
FROM allocation a LEFT JOIN scope s USING(prefix,generation)
WHERE s.prefix IS NULL OR EXISTS (
  SELECT FROM classifiable r WHERE NOT EXISTS (
    SELECT FROM candidates c WHERE (search.book_rank_filter_excludes(c.previous_filter,r.predicate)
      AND search.book_rank_filter_excludes(c.planned_filter,r.predicate)) IS NOT TRUE
  )
)
$$;

-- migrate:down
CREATE OR REPLACE FUNCTION search.discovery_book_rank_registered_cut(target text, index_uuid text, consumer text) RETURNS jsonb
LANGUAGE sql STABLE AS $$
WITH name(parts) AS (SELECT regexp_match($1,'^(.+)discovery-g([1-9][0-9]*)$')),
allocation AS MATERIALIZED (
  SELECT g.prefix,g.generation,g.incarnation,
    core.subject_retention_store_v1()||'/'||restore.restore_generation::text||'/book-facets-v1' AS lineage
  FROM name
  JOIN search.discovery_generation g ON (g.partition_no,g.prefix,g.generation,g.index_uuid)=
    (0,name.parts[1],CASE WHEN pg_input_is_valid(name.parts[2],'bigint') THEN name.parts[2]::bigint END,$2)
  JOIN dbos.workflow_writer_fence_domain restore ON restore.singleton
  WHERE g.state IN ('ready','active','retiring')
    AND NOT EXISTS (SELECT FROM search.identity_receiving_native_pending p WHERE p.physical_target=$1)
), pending AS MATERIALIZED (
  SELECT c.book_rank_previous_filter,c.book_rank_filter
  FROM allocation a JOIN search.discovery_copy c ON (c.prefix,c.generation,c.kind)=(a.prefix,a.generation,'schema:Book')
  WHERE NOT c.settled AND NOT (search.book_rank_filter_excludes(c.book_rank_previous_filter)
    AND search.book_rank_filter_excludes(c.book_rank_filter))
  LIMIT 3
), width AS MATERIALIZED (
  SELECT count(*) AS total FROM pending
), scope AS MATERIALIZED (
  SELECT search.book_rank_registered_predicate($3) AS predicate FROM width WHERE total BETWEEN 1 AND 2
)
SELECT jsonb_build_object('allocation',a.incarnation::text,'lineage',a.lineage,'lanes',(
    SELECT jsonb_agg(coalesce(l.book_rank_tip,0)::text ORDER BY lane.number)
    FROM generate_series(0,3) lane(number)
    LEFT JOIN search.public_filter_repair_authority l ON (l.physical_target,l.lane)=($1,lane.number)
  )) || CASE WHEN w.total>0 THEN '{"scope":true}'::jsonb ELSE '{}'::jsonb END
FROM allocation a CROSS JOIN width w
WHERE w.total=0 OR EXISTS (
  SELECT FROM scope s WHERE s.predicate IS NOT NULL AND NOT EXISTS (
    SELECT FROM pending p WHERE (search.book_rank_filter_excludes(p.book_rank_previous_filter,s.predicate)
      AND search.book_rank_filter_excludes(p.book_rank_filter,s.predicate)) IS NOT TRUE
  )
)
$$;

DROP FUNCTION search.book_rank_pending_candidates(text,bigint,search.book_rank_keyword_multirange,numrange);
DROP INDEX search.discovery_book_rank_unproved_intent;
CREATE INDEX discovery_book_rank_unproved_intent ON search.discovery_copy (prefix,generation)
WHERE kind='schema:Book' AND NOT settled
  AND NOT (search.book_rank_filter_excludes(book_rank_previous_filter) AND search.book_rank_filter_excludes(book_rank_filter));
DROP FUNCTION search.book_rank_word_bounds(jsonb);
DROP FUNCTION search.book_rank_keyword_bounds(jsonb);
DROP TYPE search.book_rank_keyword_range;
