UPDATE content.realm_subject_identity_work
SET after_route = :next_route::integer,
    after_realm_id = :next_realm::uuid,
    after_thread_id = :next_thread::uuid,
    complete = :complete::boolean
WHERE route = :route::integer AND source_partition = :source_partition::integer
  AND source_epoch = :epoch::integer AND source_position = :position::bigint
  AND event_id = :event_id::uuid AND original_id = :original::uuid AND NOT complete
  AND after_route = :prior_route::integer AND after_realm_id = :prior_realm::uuid
  AND after_thread_id = :prior_thread::uuid;
