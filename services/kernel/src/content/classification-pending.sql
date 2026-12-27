-- Scheduling hints only. All work rebinds the exact owner and live key.
SELECT board_id, thread_id
FROM content.classification_pending
ORDER BY queued_at, route, board_id, thread_id, source LIMIT :limit::integer;
