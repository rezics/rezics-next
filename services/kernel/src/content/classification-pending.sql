-- The immutable order groups both owners of a discussion. Freeze the high
-- Thread key in the first page's snapshot so new openings cannot extend a pass.
SELECT board_id, thread_id,
       (SELECT thread_id FROM content.classification_pending ORDER BY thread_id DESC LIMIT 1) AS high
FROM content.classification_pending
WHERE (thread_id, board_id) > (:after_thread::uuid, :after_board::uuid)
  AND thread_id <= :through_thread::uuid
ORDER BY thread_id, board_id LIMIT :limit::integer;
