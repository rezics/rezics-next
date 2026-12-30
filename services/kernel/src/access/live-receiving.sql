WITH locked AS MATERIALIZED (
  SELECT partition_no, revision, state, requested_restore, restore_generation, receiving_incarnation
  FROM access.auth_receiving_control
  WHERE partition_no = :partition_no::integer AND source_generation = :source_generation::uuid
    AND source_epoch = :source_epoch::integer AND source_owner = :source_owner::text
    AND access.auth_restore_incarnation() = :access_incarnation::uuid
  FOR UPDATE
), initial AS (
  UPDATE access.auth_receiving_control b
  SET state = 'quarantined', requested_restore = :generation::text, revision = b.revision + 1
  FROM locked l
  WHERE b.partition_no = l.partition_no AND b.revision = l.revision
    AND l.revision = 1 AND l.state = 'owner-unavailable' AND l.requested_restore IS NULL
  RETURNING b.partition_no
)
SELECT EXISTS (SELECT 1 FROM initial) OR EXISTS (
  SELECT 1 FROM locked
  WHERE requested_restore = :generation::text AND (
    (state = 'quarantined' AND restore_generation IS NULL)
    OR (state = 'active' AND restore_generation = :generation::text AND receiving_incarnation = :generation::text)
  )
) AS staged;
