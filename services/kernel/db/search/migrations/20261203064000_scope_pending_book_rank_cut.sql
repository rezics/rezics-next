-- migrate:up
-- Read a complete bounded prefix before classifying pending copies. Keep the
-- index's universal predicate so universally excluded writes cost no scan.
CREATE FUNCTION search.discovery_book_rank_registered_cut(target text, index_uuid text, consumer text) RETURNS jsonb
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

-- migrate:down
DROP FUNCTION search.discovery_book_rank_registered_cut(text,text,text);
