-- Only the database owner writes here. The issuer receives SELECT on the
-- run and incarnation tables after independent admission.
BEGIN;
CREATE TABLE IF NOT EXISTS restore_operations.auth_run (
  generation uuid PRIMARY KEY,
  system_identifier text NOT NULL,
  timeline integer NOT NULL CHECK(timeline>0),
  plan_digest text NOT NULL CHECK(plan_digest ~ '^[0-9a-f]{64}$'),
  cut_id uuid UNIQUE NOT NULL,
  main_partition integer NOT NULL DEFAULT 0 CHECK(main_partition BETWEEN 0 AND 4096),
  freeze_request uuid,
  background_turn bigint NOT NULL DEFAULT 0 CHECK(background_turn>=0),
  seal_digest text CHECK(seal_digest ~ '^[0-9a-f]{64}$'),
  seal_partition integer NOT NULL DEFAULT 0 CHECK (seal_partition BETWEEN 0 AND 4096),
  owner_after bigint NOT NULL DEFAULT 0 CHECK(owner_after>=0),
  owners_verified boolean NOT NULL DEFAULT false,
  admission_digest text CHECK(admission_digest ~ '^[0-9a-f]{64}$'),
  CHECK(admission_digest IS NULL OR (main_partition=4096 AND seal_partition=4096 AND owners_verified AND freeze_request IS NOT NULL AND seal_digest IS NOT NULL AND admission_digest=seal_digest))
);
REVOKE ALL ON restore_operations.auth_run FROM PUBLIC;
COMMIT;
