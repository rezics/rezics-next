WITH input AS (
  SELECT :partition_no::integer AS first_partition,
         :through::integer AS through_partition,
         :after_route::integer AS after_route,
         :after_id::uuid AS after_id
), span AS MATERIALIZED (
  SELECT first_partition,greatest(first_partition,through_partition) AS last_partition,
    after_route,after_id,(first_partition+1)*16 AS next_route,
    '00000000-0000-0000-0000-000000000000'::uuid AS zero_id
  FROM input i
), first_key AS MATERIALIZED (
  -- Only the first home uses the saved cursor. Later homes retain their strict zero-ID floor.
  SELECT key.route/16 AS partition_no,key.route,key.subject_id
  FROM span i CROSS JOIN LATERAL (
    SELECT s.route,s.subject_id FROM semantic.subject s
    WHERE s.route >= i.first_partition*16 AND s.route < (i.last_partition+1)*16
      AND (s.route,s.subject_id) > (
        least(i.after_route,i.next_route),
        CASE WHEN i.after_route<i.next_route THEN i.after_id ELSE i.zero_id END
      )
      AND (s.route<i.next_route OR s.route%16<>0 OR s.subject_id<>i.zero_id)
    ORDER BY s.route,s.subject_id LIMIT 1
  ) key
)
SELECT home.partition_no,p.epoch,p.write_state,key.route,key.subject_id::text AS subject_id
FROM span i
CROSS JOIN LATERAL generate_series(i.first_partition,coalesce((SELECT partition_no FROM first_key),i.last_partition))
  AS home(partition_no)
LEFT JOIN LATERAL (
  SELECT owner.epoch,owner.write_state FROM core.partition owner
  WHERE owner.partition_no=home.partition_no LIMIT 1
) p ON TRUE
LEFT JOIN first_key key ON key.partition_no=home.partition_no
ORDER BY home.partition_no;
