-- Each Platform admission is a singleton event. A former delivery cannot be
-- replaced by a native one, even if its consumer name happens to match.
SELECT position, event_seq, consumer, workflow_id, state, coordinate_only
FROM core.history_event_consumer
WHERE partition_no = :partition_no::integer AND position BETWEEN :first::bigint AND :last::bigint
ORDER BY position, event_seq, consumer
LIMIT 7;
