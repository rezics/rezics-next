-- Limit before checking placement. A long run of unavailable homes advances by ticket.
WITH due AS MATERIALIZED (
  SELECT route, target_type, target_id, activity_id, partition_no, fanout_due_at, fanout_ticket
  FROM content.feed_activity
  WHERE fanout_due_at <= statement_timestamp()
    AND (fanout_due_at, fanout_ticket) > (:after_due::text::timestamptz, :after_ticket::uuid)
  ORDER BY fanout_due_at, fanout_ticket LIMIT 16
)
SELECT d.route, d.target_type, d.target_id, d.activity_id, d.fanout_ticket,
       to_char(d.fanout_due_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS due_at,
       p.write_state = 'active' AND p.moved_to IS NULL AS writable
FROM due d JOIN core.partition p ON p.partition_no = d.partition_no
ORDER BY d.fanout_due_at, d.fanout_ticket;
