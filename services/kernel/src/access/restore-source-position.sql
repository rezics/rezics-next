SELECT current_database()::text AS database,
  (pg_catalog.pg_control_system()).system_identifier::text AS "systemIdentifier",
  (pg_catalog.pg_control_checkpoint()).timeline_id AS "sourceTimeline",
  pg_catalog.pg_current_wal_flush_lsn()::text AS flushed,
  pg_catalog.pg_current_wal_insert_lsn()::text AS inserted
WHERE NOT pg_catalog.pg_is_in_recovery()
LIMIT 1;
