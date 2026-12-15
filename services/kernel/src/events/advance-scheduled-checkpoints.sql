-- A scheduler turn is a single home with a small, variable roster of
-- independently held consumers. Keep that roster one input to the plan.
WITH roster AS MATERIALIZED (
  SELECT :partitions::integer[] AS homes, :consumers::text[] AS owners,
    :expected_epochs::integer[] AS prior_epoch, :expected_positions::bigint[] AS prior_position,
    :next_epochs::integer[] AS advance_epoch, :next_positions::bigint[] AS advance_position,
    :maintenance_events::text[] AS markers, :maintenance_limits::integer[] AS bounds
), input AS MATERIALIZED (
  SELECT requested.* FROM roster CROSS JOIN LATERAL
    unnest(homes, owners, prior_epoch, prior_position, advance_epoch, advance_position, markers, bounds)
    AS requested(partition_no, consumer, expected_epoch, expected_position, next_epoch, next_position,
      maintenance_event, maintenance_limit)
), locked AS MATERIALIZED (
  SELECT checkpoint.partition_no, checkpoint.consumer, input.next_epoch, input.next_position,
    input.maintenance_event, input.maintenance_limit
  FROM input JOIN core.consumer_checkpoint AS checkpoint USING (partition_no, consumer)
  WHERE checkpoint.position = input.expected_position
    AND checkpoint.epoch IS NOT DISTINCT FROM NULLIF(input.expected_epoch, -1)
  ORDER BY checkpoint.partition_no, checkpoint.consumer
  FOR NO KEY UPDATE OF checkpoint SKIP LOCKED
), covered AS (
  SELECT locked.*,
    CASE WHEN maintenance_limit > 0 THEN COALESCE((
      SELECT min(step.distance) - 1
      FROM generate_series(1, maintenance_limit) AS step(distance)
      -- Correlate each distance to one primary key. An anti-join across
      -- this series can rescan both sides of an entire home for every
      -- consumer. A missing or unproved singleton ends the covered prefix.
      WHERE (
        SELECT true FROM core.outbox e JOIN core.partition h USING (partition_no)
        WHERE (e.partition_no,e.position,e.event_seq)=(locked.partition_no,locked.next_position+step.distance,0)
          AND e.event_count=1 AND e.epoch=locked.next_epoch
          AND e.type=locked.maintenance_event AND e.subject IS NULL AND e.payload_state='present'
          AND CASE WHEN pg_column_size(e.data)<=128 THEN e.data='{}'::jsonb ELSE false END
          AND h.epoch=e.epoch AND h.write_state='active' AND h.moved_to IS NULL AND h.position>=e.position
          AND (
            SELECT true FROM core.outbox extra
            WHERE (extra.partition_no,extra.position)=(e.partition_no,e.position) AND extra.event_seq>0
            LIMIT 1
          ) IS NOT TRUE
      ) IS NOT TRUE
    ), maintenance_limit) ELSE 0 END AS maintenance_covered
  FROM locked
)
UPDATE core.consumer_checkpoint AS checkpoint
SET epoch = covered.next_epoch, position = covered.next_position + covered.maintenance_covered, updated_at = now()
FROM covered
WHERE checkpoint.partition_no = covered.partition_no AND checkpoint.consumer = covered.consumer
RETURNING checkpoint.partition_no, checkpoint.consumer, checkpoint.position;
