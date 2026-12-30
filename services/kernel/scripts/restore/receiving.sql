-- Run on the isolated Access database as its owner after stamping the image.
-- Only the recovery operator writes these records, after independent verification.
BEGIN;
SET LOCAL search_path TO pg_catalog;
DO $$
BEGIN
 IF NOT EXISTS (
   SELECT 1 FROM pg_catalog.pg_database d JOIN pg_catalog.pg_namespace n ON n.nspowner=d.datdba
   WHERE d.datname=current_database() AND pg_get_userbyid(d.datdba)=current_user
     AND n.nspname='restore_operations'
     AND NOT EXISTS(SELECT 1 FROM aclexplode(n.nspacl) WHERE grantee<>d.datdba)
 ) THEN RAISE EXCEPTION 'Expected private database-owner restore schema'; END IF;
END $$;

CREATE TABLE IF NOT EXISTS restore_operations.auth_receiver (
  generation uuid PRIMARY KEY,
  access_incarnation uuid NOT NULL CHECK(access_incarnation<>generation),
  database_identity text NOT NULL CHECK(octet_length(database_identity) BETWEEN 1 AND 256),
  owner_installation text NOT NULL CHECK(owner_installation ~ '^[0-9a-f]{64}$' AND owner_installation<>repeat('0',64)),
  writer_fence text NOT NULL CHECK(writer_fence ~ '^[0-9a-f]{64}$' AND writer_fence<>repeat('0',64))
);

CREATE TABLE IF NOT EXISTS restore_operations.auth_receiver_partition (
  partition_no integer NOT NULL CHECK(partition_no BETWEEN 0 AND 4095),
  generation uuid NOT NULL REFERENCES restore_operations.auth_receiver,
  control_revision bigint NOT NULL CHECK(control_revision>1),
  source_generation uuid NOT NULL,
  source_epoch integer NOT NULL,
  source_owner text NOT NULL CHECK(octet_length(source_owner) BETWEEN 1 AND 256),
  receipt_xid xid8 DEFAULT pg_current_xact_id() NOT NULL,
  PRIMARY KEY (partition_no, generation),
  UNIQUE (partition_no, control_revision)
);

CREATE TABLE IF NOT EXISTS restore_operations.auth_receiver_custody (
  route integer NOT NULL CHECK(route BETWEEN 0 AND 65535),
  partition_no integer NOT NULL CHECK(partition_no=route/16),
  account_id uuid NOT NULL,
  version integer NOT NULL CHECK(version>0),
  at timestamp with time zone NOT NULL,
  control_revision bigint NOT NULL,
  minimum_authn_epoch bigint NOT NULL CHECK(minimum_authn_epoch>0),
  source_receipt_id uuid NOT NULL,
  continuation_id uuid NOT NULL,
  physical_closure text NOT NULL CHECK(physical_closure ~ '^[0-9a-f]{64}$' AND physical_closure<>repeat('0',64)),
  receiving_closure text NOT NULL CHECK(receiving_closure ~ '^[0-9a-f]{64}$' AND receiving_closure<>repeat('0',64)),
  receipt_xid xid8 DEFAULT pg_current_xact_id() NOT NULL,
  PRIMARY KEY (route, account_id, control_revision),
  FOREIGN KEY (partition_no, control_revision)
    REFERENCES restore_operations.auth_receiver_partition (partition_no, control_revision)
);

REVOKE ALL ON restore_operations.auth_receiver, restore_operations.auth_receiver_partition,
  restore_operations.auth_receiver_custody FROM PUBLIC;
DO $$
BEGIN
 IF access.auth_restore_incarnation() IS NULL THEN
   RAISE EXCEPTION 'Expected private database-owner evidence tables and image stamp';
 END IF;
END $$;

CREATE OR REPLACE TRIGGER immutable_receipt BEFORE UPDATE OR DELETE OR TRUNCATE
 ON restore_operations.auth_receiver FOR EACH STATEMENT EXECUTE FUNCTION access.auth_erasure_immutable();
CREATE OR REPLACE TRIGGER immutable_receipt BEFORE UPDATE OR DELETE OR TRUNCATE
 ON restore_operations.auth_receiver_partition FOR EACH STATEMENT EXECUTE FUNCTION access.auth_erasure_immutable();
CREATE OR REPLACE TRIGGER immutable_receipt BEFORE UPDATE OR DELETE OR TRUNCATE
 ON restore_operations.auth_receiver_custody FOR EACH STATEMENT EXECUTE FUNCTION access.auth_erasure_immutable();
COMMIT;
