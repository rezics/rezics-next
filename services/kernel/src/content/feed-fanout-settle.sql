WITH changed AS (
  UPDATE content.feed_activity
  SET fanout_state = :state::text, fanout_attempts = :attempts::integer,
      fanout_ticket = CASE WHEN :state::text = 'pending' THEN :next_ticket::uuid END,
      fanout_due_at = CASE WHEN :state::text = 'pending'
                           THEN statement_timestamp() + :delay_seconds::integer * interval '1 second' END
  WHERE route = :route::integer AND target_type = :target_type::text
    AND target_id = :target_id::uuid AND activity_id = :activity_id::text
    AND fanout_ticket = :lease::uuid AND fanout_due_at > statement_timestamp()
  RETURNING activity_id
)
SELECT activity_id FROM changed LIMIT 1;
