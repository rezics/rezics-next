-- No registered effect receives this type. Unknown or newly registered consumers need their own closure.
SELECT e.payload_state AS payload_state FROM core.outbox e
WHERE e.partition_no=:partition_no::integer AND e.position=:position::text::bigint AND e.event_seq=:event_seq::integer
  AND e.type=:event_type::text AND e.epoch=:epoch::integer AND e.event_count=1
  AND (e.payload_state='minimized' OR (e.subject=:account_id::text AND e.data='{}'::jsonb))
  AND EXISTS (
    SELECT 1 FROM core.partition p WHERE p.partition_no=:partition_no::integer AND p.epoch=e.epoch
      AND p.write_state='active' AND p.position>=e.position
  )
  AND EXISTS (
    SELECT 1 FROM core.consumer_checkpoint c WHERE c.partition_no=:partition_no::integer
      AND c.consumer='effects' AND c.epoch=e.epoch AND c.position>=e.position FOR SHARE OF c
  )
  AND NOT EXISTS (
    SELECT 1 FROM core.history_event_consumer c WHERE c.partition_no=:partition_no::integer
      AND c.position=e.position AND c.event_seq=e.event_seq
  )
LIMIT 1 FOR UPDATE OF e;
