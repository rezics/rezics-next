WITH input AS (
  SELECT :partition_no::integer AS first_partition,
         :through::integer AS through_partition,
         :after_route::integer AS after_route,
         :after_id::uuid AS after_id,
         :claim_inputs::boolean AS claim_inputs
), span AS MATERIALIZED (
  SELECT i.first_partition,greatest(i.first_partition,i.through_partition) AS last_partition,
    i.claim_inputs,edge.next_route,
    least(i.after_route,edge.next_route) AS cursor_route,
    CASE WHEN i.after_route<edge.next_route THEN i.after_id ELSE edge.zero_id END AS cursor_id,
    edge.zero_id
  FROM input i CROSS JOIN LATERAL (
    SELECT (i.first_partition+1)*16 AS next_route,'00000000-0000-0000-0000-000000000000'::uuid AS zero_id
  ) edge
), candidates AS MATERIALIZED (
  -- Only the first home uses the saved cursor. Later homes retain their strict zero-ID floor.
  SELECT candidate.* FROM span i CROSS JOIN LATERAL (
    (SELECT a.route,a.account_id FROM access.account a
     WHERE a.route >= i.first_partition*16 AND a.route < (i.last_partition+1)*16
       AND (a.route,a.account_id) > (i.cursor_route,i.cursor_id)
       AND (a.route<i.next_route OR a.route%16<>0 OR a.account_id<>i.zero_id)
     ORDER BY a.route,a.account_id LIMIT 1)
    UNION ALL
    (SELECT a.route,a.account_id FROM access.account_discovery_intent a
     WHERE a.route >= i.first_partition*16 AND a.route < (i.last_partition+1)*16
       AND (a.route,a.account_id) > (i.cursor_route,i.cursor_id)
       AND (a.route<i.next_route OR a.route%16<>0 OR a.account_id<>i.zero_id)
     ORDER BY a.route,a.account_id LIMIT 1)
    UNION ALL
    (SELECT a.route,a.account_id FROM access.account_discovery_claim_intent a
     WHERE i.claim_inputs
       AND a.route >= i.first_partition*16 AND a.route < (i.last_partition+1)*16
       AND (a.route,a.account_id) > (i.cursor_route,i.cursor_id)
       AND (a.route<i.next_route OR a.route%16<>0 OR a.account_id<>i.zero_id)
     ORDER BY a.route,a.account_id LIMIT 1)
  ) candidate
), first_keys AS MATERIALIZED (
  -- Return all arm lookaheads for accounting. The receipt keeps only the earliest home.
  SELECT min(route)/16 AS partition_no,
    (array_agg(candidate.route ORDER BY candidate.route,candidate.account_id))[1] AS route,
    (array_agg(candidate.account_id ORDER BY candidate.route,candidate.account_id))[1] AS account_id,
    count(*)::integer AS candidate_count,
    jsonb_agg(jsonb_build_array(candidate.route,candidate.account_id::text)
      ORDER BY candidate.route,candidate.account_id) AS candidate_keys
  FROM candidates candidate
)
SELECT home.partition_no,p.epoch,p.write_state,key.route,key.account_id::text AS account_id,
  coalesce(key.candidate_count,0) AS candidate_count,coalesce(key.candidate_keys,'[]'::jsonb) AS candidate_keys
FROM span i
CROSS JOIN LATERAL generate_series(i.first_partition,coalesce((SELECT partition_no FROM first_keys),i.last_partition))
  AS home(partition_no)
LEFT JOIN LATERAL (
  SELECT owner.epoch,owner.write_state FROM core.partition owner
  WHERE owner.partition_no=home.partition_no LIMIT 1
) p ON TRUE
LEFT JOIN first_keys key ON key.partition_no=home.partition_no
ORDER BY home.partition_no;
