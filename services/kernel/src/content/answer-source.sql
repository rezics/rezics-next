SELECT first_post_id, question, answer_selection_id, accepted_answer_post_id, accepted_answer_revision_id
FROM content.thread
WHERE route = :route::integer AND thread_id = :thread_id::uuid AND board_id = :board_id::uuid
  AND kind = 'discussion' AND availability = 'available'
  AND visibility IN ('published', 'protected') AND first_post_id IS NOT NULL
LIMIT 1;
