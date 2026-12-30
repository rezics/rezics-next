-- Run once as the database owner on a new live Access database, before receiving.sql.
-- An existing identity belongs to its original installation or recovery procedure.
BEGIN;
SET LOCAL search_path TO pg_catalog;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '5s';
DO $$
BEGIN
  IF current_user <> session_user OR pg_is_in_recovery() OR pg_last_wal_replay_lsn() IS NOT NULL OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_database d
    WHERE d.datname = current_database() AND pg_get_userbyid(d.datdba) = current_user
  ) THEN RAISE EXCEPTION 'Live Access database owner required'; END IF;
  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'restore_operations'
      AND c.relname IN ('incarnation', 'auth_receiver', 'auth_receiver_partition', 'auth_receiver_custody')
  ) THEN RAISE EXCEPTION 'Access database already marked'; END IF;
  PERFORM (pg_control_system()).system_identifier, (pg_control_checkpoint()).timeline_id;
END $$;

CREATE SCHEMA IF NOT EXISTS restore_operations;
REVOKE ALL ON SCHEMA restore_operations FROM PUBLIC;
CREATE TABLE restore_operations.incarnation (
  singleton boolean PRIMARY KEY CHECK (singleton),
  incarnation uuid NOT NULL,
  prior_incarnation uuid,
  replayed_through pg_lsn
);
REVOKE ALL ON restore_operations.incarnation FROM PUBLIC;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_database d
    JOIN pg_catalog.pg_namespace n ON n.nspname = 'restore_operations' AND n.nspowner = d.datdba
    JOIN pg_catalog.pg_class c ON c.relnamespace = n.oid AND c.relname = 'incarnation' AND c.relowner = d.datdba
    WHERE d.datname = current_database()
      AND NOT EXISTS (SELECT 1 FROM aclexplode(n.nspacl) WHERE grantee <> d.datdba)
      AND NOT EXISTS (SELECT 1 FROM aclexplode(c.relacl) WHERE grantee <> d.datdba)
  ) THEN RAISE EXCEPTION 'Expected a private database-owner installation'; END IF;
END $$;
INSERT INTO restore_operations.incarnation (singleton, incarnation) VALUES (true, gen_random_uuid());
COMMIT;

SELECT pg_catalog.current_database()::text AS database,
       (pg_catalog.pg_control_system()).system_identifier::text AS "systemIdentifier",
       (pg_catalog.pg_control_checkpoint()).timeline_id AS timeline, incarnation
FROM ONLY restore_operations.incarnation WHERE singleton;
