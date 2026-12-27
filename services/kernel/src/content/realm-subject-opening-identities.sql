SELECT original_id, terminal_id, identity_epoch, discussion_type
FROM content.realm_subject_candidate
WHERE route = :route::integer AND realm_id = :realm::uuid AND thread_id = :thread::uuid
  AND original_id = ANY(:originals::uuid[]);
