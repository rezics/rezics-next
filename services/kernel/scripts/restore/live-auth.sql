-- First installation only. Run offline as the Auth database owner after
-- migration. A retry must inspect the existing installation, never rotate it.
BEGIN;
SET LOCAL search_path = pg_catalog, pg_temp;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '5s';
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_database WHERE datname=current_database() AND datdba=current_user::regrole
  ) THEN RAISE EXCEPTION 'Auth database owner required'; END IF;
  LOCK TABLE public.auth_restore_generation IN SHARE MODE;
  IF pg_is_in_recovery() OR pg_last_wal_replay_lsn() IS NOT NULL
    OR EXISTS (SELECT 1 FROM pg_namespace WHERE nspname='restore_operations')
    OR EXISTS (SELECT 1 FROM public.auth_restore_generation LIMIT 1)
  THEN RAISE EXCEPTION 'Recovered Auth requires independent admission'; END IF;
END $$;

CREATE SCHEMA receiving_operations;
REVOKE ALL ON SCHEMA receiving_operations FROM PUBLIC;
CREATE TABLE receiving_operations.installation (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  incarnation uuid NOT NULL DEFAULT gen_random_uuid(),
  system_identifier text NOT NULL,
  timeline integer NOT NULL CHECK (timeline>0),
  database_name text NOT NULL
);
REVOKE ALL ON receiving_operations.installation FROM PUBLIC;
-- Refuse inherited default grants. Grant the specific reader access only
-- after committing this private identity.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_namespace n, LATERAL aclexplode(n.nspacl) a
    WHERE n.nspname='receiving_operations' AND a.grantee<>n.nspowner
  ) OR EXISTS (
    SELECT 1 FROM pg_class c, LATERAL aclexplode(c.relacl) a
    WHERE c.oid='receiving_operations.installation'::regclass AND a.grantee<>c.relowner
  ) THEN RAISE EXCEPTION 'Private Auth installation required'; END IF;
END $$;
INSERT INTO receiving_operations.installation(system_identifier,timeline,database_name)
VALUES ((pg_control_system()).system_identifier::text,(pg_control_checkpoint()).timeline_id,current_database())
RETURNING incarnation,system_identifier AS "systemIdentifier",timeline,database_name AS database;
COMMIT;
