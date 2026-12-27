SELECT board_id, thread_id,
       (SELECT thread_id FROM content.classification_pending
        WHERE board_id = :board_id::uuid ORDER BY thread_id DESC LIMIT 1) AS high
FROM content.classification_pending
WHERE board_id = :board_id::uuid AND thread_id > :after_thread::uuid
  AND thread_id <= :through_thread::uuid
ORDER BY thread_id LIMIT :limit::integer;
