SELECT board_id, thread_id
FROM content.classification_pending
WHERE board_id = :board_id::uuid
ORDER BY queued_at, route, thread_id, source LIMIT :limit::integer;
