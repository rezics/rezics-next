-- Platform dispositions belong to slot zero, including organization close.
-- A former delivery cannot be replaced even when its consumer name matches.
SELECT position, event_seq, consumer, workflow_id, state, coordinate_only
FROM core.history_event_consumer
WHERE partition_no = :partition_no::integer AND position BETWEEN :first::bigint AND :last::bigint
ORDER BY position, event_seq, consumer
LIMIT 7;
