SELECT original_id AS subject_id, thread_id, opening_id, revision_id, board_id
FROM content.realm_subject_candidate
WHERE route = :route::integer AND realm_id = :realm_id::uuid
  AND active AND kind = 'discussion' AND original_id = terminal_id
  AND discussion_type = :subject_type::text
  AND (terminal_id, thread_id) >= (:start_subject::uuid, :start_thread::uuid)
  AND terminal_id <= :last_subject::uuid
ORDER BY terminal_id, thread_id
LIMIT :limit::integer;
