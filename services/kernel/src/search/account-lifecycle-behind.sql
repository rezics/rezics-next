SELECT consumer
FROM core.consumer_checkpoint
WHERE partition_no = :partition_no::integer AND position < :position::bigint
ORDER BY position
LIMIT 1 FOR SHARE;
