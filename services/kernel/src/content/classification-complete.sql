-- A fresh locator may extend the immutable order. Compare while holding the
-- generation row lock, including when two publishers finish out of order.
WITH closed AS (
  DELETE FROM content.classification_pending
  WHERE route = :route::integer AND board_id = :board_id::uuid AND thread_id = :thread_id::uuid AND NOT source
  RETURNING route, board_id, thread_id, dirty
)
INSERT INTO content.classification_generation AS prior
  (route, board_id, high_published_at, high_thread_id, continuation)
SELECT route, board_id, :published_at::timestamptz, thread_id,
       CASE WHEN :fresh::boolean THEN '00000000-0000-0000-0000-000000000000'::uuid ELSE gen_random_uuid() END
FROM closed WHERE dirty
ON CONFLICT (route, board_id) DO UPDATE SET
  generation = EXCLUDED.generation,
  continuation = CASE WHEN :fresh::boolean AND
    (EXCLUDED.high_published_at, EXCLUDED.high_thread_id) > (prior.high_published_at, prior.high_thread_id)
    THEN prior.continuation ELSE gen_random_uuid() END,
  high_published_at = greatest(prior.high_published_at, EXCLUDED.high_published_at),
  high_thread_id = CASE WHEN
    (EXCLUDED.high_published_at, EXCLUDED.high_thread_id) > (prior.high_published_at, prior.high_thread_id)
    THEN EXCLUDED.high_thread_id ELSE prior.high_thread_id END;
