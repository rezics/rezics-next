WITH claimed AS (
  UPDATE content.feed_activity
  SET fanout_due_at = statement_timestamp() + :lease_seconds::integer * interval '1 second',
      fanout_ticket = :lease::uuid
  WHERE route = :route::integer AND target_type = :target_type::text
    AND target_id = :target_id::uuid AND activity_id = :activity_id::text
    AND fanout_ticket = :ticket::uuid AND (:resume::boolean OR fanout_due_at <= statement_timestamp())
  RETURNING activity, fanout_attempts
)
SELECT activity, fanout_attempts FROM claimed LIMIT 1;
