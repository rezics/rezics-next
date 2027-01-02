-- unbound: one local admission record and one ticket in its specified home. The installation
-- bounds pg_prepared_xacts at 256. Only the decision can release a stale lock.
INSERT INTO access.main_authority_delivery(partition_no, attempt_id, binding, installation)
SELECT :partition_no::integer, :attempt_id::uuid, :binding::text, installation
FROM access.main_recovery
WHERE partition_no = 0 AND installation = :installation::uuid AND binding = :recovery_binding::text
  AND database_name = current_database() AND worker_role = current_user
  AND server_start = pg_postmaster_start_time()
  AND observed_at BETWEEN statement_timestamp() - interval '10 seconds' AND statement_timestamp()
  AND (oldest_delivery IS NULL OR oldest_delivery >= statement_timestamp() - interval '30 seconds')
  AND (newest_delivery IS NULL OR newest_delivery <= statement_timestamp() + interval '5 seconds')
  AND NOT EXISTS (
    SELECT FROM pg_prepared_xacts WHERE database = current_database() AND gid LIKE 'rzmain1:%'
      AND (owner <> current_user OR prepared < statement_timestamp() - interval '30 seconds'
        OR prepared > statement_timestamp() + interval '5 seconds')
  );
