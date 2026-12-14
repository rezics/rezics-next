-- One validated prefix, no maintenance lookahead. Do not wait on a competing worker.
WITH locked AS MATERIALIZED (
  SELECT partition_no, consumer
  FROM core.consumer_checkpoint AS checkpoint
  WHERE partition_no = :partition_no::integer AND consumer = :consumer::text
    AND position = :expected_position::bigint
    AND epoch IS NOT DISTINCT FROM NULLIF(:expected_epoch::integer, -1)
  FOR NO KEY UPDATE OF checkpoint SKIP LOCKED
)
UPDATE core.consumer_checkpoint AS checkpoint
SET epoch = :next_epoch::integer, position = :next_position::bigint, updated_at = now()
FROM locked
WHERE (checkpoint.partition_no, checkpoint.consumer) = (locked.partition_no, locked.consumer)
RETURNING checkpoint.partition_no, checkpoint.consumer, checkpoint.position;
