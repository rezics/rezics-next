-- Run once per materialization as its database owner, still isolated.
BEGIN;
CREATE SCHEMA IF NOT EXISTS restore_operations;
REVOKE ALL ON SCHEMA restore_operations FROM PUBLIC;
CREATE TABLE IF NOT EXISTS restore_operations.incarnation (
  singleton boolean PRIMARY KEY CHECK (singleton),
  incarnation uuid NOT NULL,
  prior_incarnation uuid,
  replayed_through pg_lsn
);
ALTER TABLE restore_operations.incarnation ADD COLUMN IF NOT EXISTS prior_incarnation uuid;
ALTER TABLE restore_operations.incarnation ADD COLUMN IF NOT EXISTS replayed_through pg_lsn;
REVOKE ALL ON restore_operations.incarnation FROM PUBLIC;
DO $$
BEGIN
  IF pg_is_in_recovery() OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_database d
    JOIN pg_catalog.pg_namespace n ON n.nspname='restore_operations' AND n.nspowner=d.datdba
    JOIN pg_catalog.pg_class c ON c.oid='restore_operations.incarnation'::regclass
      AND c.relowner=d.datdba AND c.relkind='r' AND c.relnamespace=n.oid
    WHERE d.datname=current_database() AND d.datdba=current_user::regrole
  ) THEN RAISE EXCEPTION 'Recovery database owner required'; END IF;
END $$;
INSERT INTO restore_operations.incarnation AS previous(singleton, incarnation, replayed_through)
VALUES (true, gen_random_uuid(), pg_last_wal_replay_lsn())
ON CONFLICT(singleton) DO UPDATE SET incarnation=excluded.incarnation,
  prior_incarnation=previous.incarnation, replayed_through=excluded.replayed_through;
COMMIT;
SELECT current_database() AS database, (pg_control_system()).system_identifier::text AS "systemIdentifier",
       (pg_control_checkpoint()).timeline_id AS timeline, incarnation, prior_incarnation AS "priorIncarnation",
       replayed_through AS "replayedThrough"
FROM restore_operations.incarnation WHERE singleton;
