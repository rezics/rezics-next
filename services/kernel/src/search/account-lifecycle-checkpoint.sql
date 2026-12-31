SELECT consumer
FROM core.consumer_checkpoint
WHERE partition_no = :partition_no::integer AND consumer = :consumer::text
  AND position >= :position::bigint
LIMIT 1 FOR SHARE;
