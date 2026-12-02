-- migrate:up
ALTER TABLE search.public_filter_observation ADD COLUMN book_rank_copy_cut jsonb;

-- A publication cut describes Search's managed copy writers. The actual PIT
-- opener must compare this value across its physical dispatch before retention.
CREATE FUNCTION search.discovery_book_rank_copy_cut(target text,index_uuid text)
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

-- migrate:down
DROP FUNCTION search.discovery_book_rank_copy_cut(text,text);
ALTER TABLE search.public_filter_observation DROP COLUMN book_rank_copy_cut;
