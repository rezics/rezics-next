SELECT thread_id, opening_id, revision_id, board_id
FROM content.realm_subject_candidate
WHERE route = :route::integer AND realm_id = :realm_id::uuid
  AND active AND kind = 'discussion' AND public_concept AND original_id = terminal_id
  AND terminal_id = :tag::uuid AND thread_id > :after_thread::uuid
ORDER BY thread_id
LIMIT :limit::integer;
