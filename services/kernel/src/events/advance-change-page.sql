-- unbound: no receiver work, maintenance look-ahead, or forced checkpoint.
-- A competing grant may win any subset between the two statements.
WITH proposed AS MATERIALIZED (
  SELECT * FROM unnest($1::integer[], $2::text[], $3::integer[], $4::bigint[], $5::integer[], $6::bigint[])
    AS r(partition_no,consumer,expected_epoch,expected_position,next_epoch,next_position)
), claimed AS MATERIALIZED (
  SELECT c.partition_no,c.consumer,r.next_epoch,r.next_position
  FROM proposed r JOIN core.consumer_checkpoint c USING (partition_no,consumer)
  JOIN core.partition h USING (partition_no)
  WHERE c.position=r.expected_position AND c.epoch IS NOT DISTINCT FROM NULLIF(r.expected_epoch,-1)
    AND h.write_state='active' AND h.moved_to IS NULL AND h.epoch=r.next_epoch AND h.position>=r.next_position
  ORDER BY c.partition_no,c.consumer
  FOR NO KEY UPDATE OF c SKIP LOCKED
)
UPDATE core.consumer_checkpoint c
SET epoch=a.next_epoch,position=a.next_position,updated_at=now()
FROM claimed a
WHERE (c.partition_no,c.consumer)=(a.partition_no,a.consumer)
RETURNING c.partition_no,c.consumer;
