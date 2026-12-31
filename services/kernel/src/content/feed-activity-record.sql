WITH changed AS (
  INSERT INTO content.feed_activity
    (route, target_type, target_id, activity_id, occurred_at, activity, fanout_state, fanout_due_at, fanout_ticket)
  VALUES (:route::integer, :target_type::text, :target_id::uuid, :activity_id::text,
          :occurred_at::timestamptz, :activity::jsonb, 'pending', statement_timestamp(), gen_random_uuid())
  ON CONFLICT (route, target_type, target_id, activity_id) DO NOTHING
  RETURNING activity_id
)
SELECT activity_id FROM changed LIMIT 1;
