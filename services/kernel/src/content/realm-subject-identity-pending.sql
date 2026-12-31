-- unbound: seek one pending event across routes, then resolve its original only at the native home
SELECT route, source_partition, source_epoch, source_position, event_id
FROM content.realm_subject_identity_work
WHERE NOT complete
  AND (route, source_partition, source_epoch, source_position, event_id) <
      (:route::integer, :source_partition::integer, :source_epoch::integer, :source_position::bigint, :event_id::uuid)
ORDER BY route DESC, source_partition DESC, source_epoch DESC, source_position DESC, event_id DESC
LIMIT 1;
