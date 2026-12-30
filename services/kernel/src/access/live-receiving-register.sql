-- Hold the private stamp and current Source through the subsequent control transition.
WITH source AS MATERIALIZED (
  SELECT s.partition_no, s.generation, s.source_epoch, s.source_owner
  FROM core.partition p JOIN access.auth_erasure_source s USING (partition_no)
  WHERE p.partition_no = :partition_no::integer AND p.write_state = 'active' AND s.initialized
    AND p.epoch = s.source_epoch AND p.node = s.source_owner
    AND octet_length(s.source_owner) BETWEEN 1 AND 256
    AND current_user = session_user AND access.auth_restore_incarnation() = :access_incarnation::uuid
  FOR SHARE OF p, s
), registered AS (
  INSERT INTO access.auth_receiving_control (partition_no, source_generation, source_epoch, source_owner)
  SELECT partition_no, generation, source_epoch, source_owner FROM source
  ON CONFLICT (partition_no) DO NOTHING
)
SELECT generation, source_epoch, source_owner FROM source LIMIT 1;
