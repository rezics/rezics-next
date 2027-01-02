-- unbound: one private issuer identity and its permanent Main enrollment.
-- Restore may rotate the writer generation. Existing decisions still belong
-- to the original installation, independent of that generation and release.
SELECT i.installation::text AS installation
FROM core.work_history_installation i
JOIN dbos.workflow_history_control h USING (singleton, installation)
WHERE i.singleton AND h.version = 1 AND NOT pg_is_in_recovery()
  AND to_regclass('platform_control.installation') IS NOT NULL
  AND EXISTS (SELECT FROM access.main_erasure_receiving WHERE partition_no = 0 AND singleton)
LIMIT 1;
