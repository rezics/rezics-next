WITH input AS NOT MATERIALIZED (
  SELECT k.route, k.thread_id
  FROM jsonb_to_recordset(:keys::jsonb) AS k(route integer, thread_id uuid)
)
SELECT input.thread_id,
       thread.board_id,
       thread.security_revision::text AS thread_security_revision,
       thread.visibility AS thread_visibility,
       thread.availability AS thread_availability,
       opening.coverage_state,
       opening.coverage_generation::text AS coverage_generation,
       opening.coverage_epoch,
       opening.coverage_position::text AS coverage_position,
       opening.coverage_event_seq,
       opening.coverage_reply_count::text AS reply_count,
       opening.coverage_latest_post_id,
       to_char(opening.coverage_latest_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS latest_at,
       opening.coverage_thread_security_revision::text AS covered_thread_security_revision,
       opening.coverage_board_id,
       opening.coverage_board_security_revision::text AS covered_board_security_revision,
       opening.coverage_board_generation::text AS covered_board_generation
FROM input
CROSS JOIN LATERAL (
  SELECT t.route, t.thread_id, t.board_id, t.security_revision, t.visibility, t.availability, t.first_post_id
  FROM content.thread t
  WHERE t.route = input.route AND t.thread_id = input.thread_id AND NOT t.interactive_pilot
  LIMIT 1
) AS thread
LEFT JOIN LATERAL (
  SELECT e.post_id, e.coverage_state, e.coverage_generation, e.coverage_epoch, e.coverage_position, e.coverage_event_seq,
         e.coverage_reply_count, e.coverage_latest_post_id, e.coverage_latest_at,
         e.coverage_thread_security_revision, e.coverage_board_id, e.coverage_board_security_revision,
         e.coverage_board_generation
  FROM content.conversation_activity_episode e
  WHERE e.route = thread.route AND e.thread_id = thread.thread_id AND e.opening
  LIMIT 1
) AS opening ON opening.post_id = thread.first_post_id;
