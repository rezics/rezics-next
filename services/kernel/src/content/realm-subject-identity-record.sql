-- Replaying an exact source preserves both its candidate cursor and terminal state.
INSERT INTO content.realm_subject_identity_work
  (route, source_partition, source_epoch, source_position, event_id, original_id)
VALUES (:route::integer, :source_partition::integer, :source_epoch::integer, :source_position::bigint,
        :event_id::uuid, :original_id::uuid)
ON CONFLICT DO NOTHING;
