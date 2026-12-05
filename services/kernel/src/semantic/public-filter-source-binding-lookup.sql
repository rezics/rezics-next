/* semantic.native-keyed:4:12 */
WITH input AS (SELECT :release_digest::text AS release_digest)
SELECT d.read_definition::text,s.source_id::text,s.configuration::text,s.owner_epoch,
  d.capture,d.dependency_keys,
  EXISTS (SELECT FROM semantic.definition_release base WHERE base.route=0 AND base.digest=i.release_digest) AS base_present
FROM core.partition p
CROSS JOIN input i
JOIN semantic.public_filter_source s ON s.partition_no=p.partition_no AND s.owner_epoch=p.epoch
LEFT JOIN semantic.public_filter_read_definition d
  ON (d.partition_no,d.source_id,d.configuration)=(s.partition_no,s.source_id,s.configuration)
  AND d.release_digest=i.release_digest AND d.capture_digest=:capture_digest::text
  AND d.capture=:capture::text AND d.dependency_keys=:dependency_keys::jsonb AND d.coverage_keys=:coverage_keys::text[]
WHERE p.partition_no=0 AND p.write_state='active' AND p.epoch>0
  AND s.route_digest=:route_digest::text AND s.family='global-subject-v1';
