SELECT original_id, after_route, after_realm_id, after_thread_id, complete
FROM content.realm_subject_identity_work
WHERE route = :route::integer AND source_partition = :source_partition::integer
  AND source_epoch = :source_epoch::integer AND source_position = :source_position::bigint
  AND event_id = :event_id::uuid
LIMIT 1;
