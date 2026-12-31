-- unbound: one local readiness record and two index endpoints. Keep delivery
-- scans out of writers' serializable snapshots of the queue they append to.
WITH published AS (
  INSERT INTO access.main_recovery (
    partition_no, installation, binding, worker_run, database_name, worker_role, server_start, observed_at,
    oldest_delivery, newest_delivery
  )
  VALUES (
    0, :installation::uuid, :binding::text, :worker_run::uuid, current_database(), current_user,
    pg_postmaster_start_time(), statement_timestamp(),
    (SELECT queued_at FROM access.main_authority_delivery ORDER BY queued_at LIMIT 1),
    (SELECT queued_at FROM access.main_authority_delivery ORDER BY queued_at DESC LIMIT 1)
  )
  ON CONFLICT (partition_no) DO UPDATE SET
    installation = excluded.installation, binding = excluded.binding, worker_run = excluded.worker_run,
    database_name = excluded.database_name,
    worker_role = excluded.worker_role, server_start = excluded.server_start, observed_at = excluded.observed_at,
    oldest_delivery = excluded.oldest_delivery, newest_delivery = excluded.newest_delivery
  RETURNING oldest_delivery, observed_at
)
SELECT extract(epoch FROM observed_at)::float8 AS observed_at,
       extract(epoch FROM oldest_delivery)::float8 AS oldest_delivery,
       (SELECT extract(epoch FROM min(prepared))::float8 FROM pg_prepared_xacts
        WHERE database = current_database() AND gid LIKE 'rzmain1:%') AS oldest_prepared
FROM published LIMIT 1;
