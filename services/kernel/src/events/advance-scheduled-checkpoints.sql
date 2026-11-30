WITH input AS MATERIALIZED (
  SELECT * FROM unnest(:partitions::integer[], :consumers::text[], :expected_epochs::integer[],
    :expected_positions::bigint[], :next_epochs::integer[], :next_positions::bigint[])
    AS requested(partition_no, consumer, expected_epoch, expected_position, next_epoch, next_position)
), locked AS MATERIALIZED (
  SELECT checkpoint.partition_no, checkpoint.consumer, input.next_epoch, input.next_position
  FROM input JOIN core.consumer_checkpoint AS checkpoint USING (partition_no, consumer)
  WHERE checkpoint.position = input.expected_position
    AND checkpoint.epoch IS NOT DISTINCT FROM NULLIF(input.expected_epoch, -1)
  ORDER BY checkpoint.partition_no, checkpoint.consumer
  FOR NO KEY UPDATE OF checkpoint SKIP LOCKED
)
UPDATE core.consumer_checkpoint AS checkpoint
SET epoch = locked.next_epoch, position = locked.next_position, updated_at = now()
FROM locked
WHERE checkpoint.partition_no = locked.partition_no AND checkpoint.consumer = locked.consumer
RETURNING checkpoint.partition_no, checkpoint.consumer;
