-- A lease is also a wake-up after a worker exits. Retire stale and exhausted
-- entries in the same point write, including a lost third attempt.
WITH due AS (
  SELECT route, board_id, signal_id,
         assessment IS NULL AND assessment_attempt < 3 AND expires_at > clock_timestamp()
         AND detected_at > GREATEST(clock_timestamp(), :as_of::text::timestamptz) - interval '24 hours' AS eligible
  FROM content.publication_frequency_signal
  WHERE route = :route::integer AND board_id = :board_id::uuid AND signal_id = :signal_id::uuid
    AND assessment_due_at = :due_at::text::timestamptz AND assessment_due_at <= statement_timestamp()
  FOR UPDATE SKIP LOCKED
), claimed AS (
  UPDATE content.publication_frequency_signal s
  SET assessment_attempt = s.assessment_attempt + due.eligible::integer,
      assessment_due_at = CASE WHEN due.eligible THEN clock_timestamp() + interval '45 seconds' END
  FROM due
  WHERE s.route = :route::integer AND s.board_id = due.board_id AND s.signal_id = due.signal_id
  RETURNING s.post_id, s.thread_id, s.revision_id, s.assessment_attempt, s.assessment_due_at
)
SELECT post_id, thread_id, revision_id, assessment_attempt, assessment_due_at::text AS lease
FROM claimed WHERE assessment_due_at IS NOT NULL LIMIT 1;
