-- The writer appends its link event at this position in the same command.
INSERT INTO semantic.relation_publication (
  partition_no, origin_epoch, origin_position, publication_id, dirty_keys, origin_input
)
SELECT home.partition_no, home.epoch, home.position + 1, :publication_id::uuid, :dirty_keys::integer, :origin_input::jsonb
FROM core.partition AS home
WHERE home.partition_no = :partition::integer AND home.write_state = 'active'
  AND (:global_visibility::boolean OR EXISTS (
    SELECT FROM semantic.relation_context_slot AS registered
    WHERE (registered.route, registered.subject_id, registered.slot_id) =
      (:route::integer, :subject::uuid, :slot::uuid)
  ))
RETURNING publication_id::text;
