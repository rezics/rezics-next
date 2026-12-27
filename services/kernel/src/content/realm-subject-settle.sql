-- Fence the exact completed Thread batch before releasing the source ticket.
-- Retain a durable edit observation even when no original survives the edit.
WITH settled AS (
  UPDATE content.realm_subject_generation g
  SET opening_changes = gen_random_uuid(), revision = revision + 1
  WHERE g.route = :route::integer AND g.realm_id = :realm_id::uuid
    AND EXISTS (
      SELECT 1 FROM content.realm_subject_thread_fence f
      WHERE f.route = g.route AND f.realm_id = g.realm_id AND f.thread_id = :thread_id::uuid
        AND f.source_epoch = :epoch::integer AND f.source_position = :position::bigint
    )
  RETURNING realm_id
)
SELECT realm_id FROM settled LIMIT 1;
