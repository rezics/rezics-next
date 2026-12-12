-- The visible releases share a session cut. Each still has its own merge barrier.
SELECT NOT EXISTS (
  SELECT 1
  FROM unnest(:partitions::integer[], :epochs::integer[], :positions::bigint[])
    AS seen(partition_no, epoch, position)
  LEFT JOIN LATERAL (
    SELECT c.epoch, c.position FROM core.consumer_checkpoint c
    WHERE c.partition_no = seen.partition_no AND c.consumer = :consumer::text
    LIMIT 1
  ) AS checkpoint ON true
  WHERE checkpoint.epoch IS NULL OR (checkpoint.epoch, checkpoint.position) < (seen.epoch, seen.position)
) AND NOT EXISTS (
  SELECT 1
  FROM unnest(:routes::integer[], :subjects::uuid[]) AS requested(route, subject_id)
  JOIN LATERAL (
    SELECT 1 FROM semantic.merge_member m
    WHERE (m.route, m.subject_id) = (requested.route, requested.subject_id)
      AND m.phase <> 'done'
    LIMIT 1
  ) AS pending ON true
) AS covered LIMIT 1;
