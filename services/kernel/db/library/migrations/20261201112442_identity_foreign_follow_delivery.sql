-- migrate:up
ALTER TABLE library.identity_epoch_mapping_follow_cursor
  ADD COLUMN dispatch_after_unit integer NOT NULL DEFAULT 0 CHECK (dispatch_after_unit>=0);
ALTER TABLE library.identity_epoch_mapping_follow_original_handoff
  ADD COLUMN enrollment_xid xid,
  ADD COLUMN owner_eof_epoch integer,
  ADD COLUMN owner_eof_position bigint,
  ADD COLUMN owner_eof_transaction_id uuid,
  ADD CONSTRAINT identity_epoch_foreign_follow_owner_eof_shape CHECK (
    (enrollment_xid IS NULL AND owner_eof_epoch IS NULL AND owner_eof_position IS NULL AND owner_eof_transaction_id IS NULL)
    OR (enrollment_xid IS NOT NULL AND owner_eof_epoch IS NOT NULL AND owner_eof_epoch>0
      AND owner_eof_position IS NOT NULL AND owner_eof_position>0 AND owner_eof_transaction_id IS NOT NULL)
  );
CREATE INDEX identity_epoch_mapping_follow_original_dispatch
  ON library.identity_epoch_mapping_follow_original_handoff(partition_no,job_id,job_epoch,unit)
  WHERE owner_eof_transaction_id IS NULL;

CREATE TABLE library.identity_epoch_foreign_follow_delivery (
  partition_no integer NOT NULL,
  job_id uuid NOT NULL,
  job_epoch bigint NOT NULL CHECK(job_epoch>0),
  unit integer NOT NULL CHECK(unit>0),
  original uuid NOT NULL,
  binding_digest text NOT NULL CHECK(binding_digest ~ '^[0-9a-f]{64}$'),
  disposition text NOT NULL CHECK(disposition IN ('OLD','NEW')),
  after_partition integer CHECK(after_partition BETWEEN 0 AND 4095),
  after_account uuid,
  exhausted boolean NOT NULL,
  transaction_id uuid NOT NULL,
  PRIMARY KEY(partition_no,job_id,job_epoch,unit),
  CHECK (partition_no=(get_byte(uuid_send(original),10)*256+get_byte(uuid_send(original),11))/16),
  CHECK (partition_no<>(get_byte(uuid_send(job_id),10)*256+get_byte(uuid_send(job_id),11))/16),
  CHECK ((after_partition IS NULL)=(after_account IS NULL)),
  CHECK (NOT exhausted OR (disposition='NEW' AND after_account IS NULL))
);

CREATE TABLE library.identity_epoch_foreign_follow_recipient (
  partition_no integer NOT NULL,
  job_id uuid NOT NULL,
  job_epoch bigint NOT NULL,
  unit integer NOT NULL,
  disposition text NOT NULL CHECK(disposition IN ('OLD','NEW')),
  account_id uuid NOT NULL,
  blocked_home integer NOT NULL CHECK(blocked_home BETWEEN 0 AND 4095),
  reason text NOT NULL CHECK (reason IN ('foreign-owner','foreign-target')),
  transaction_id uuid NOT NULL,
  PRIMARY KEY(partition_no,job_id,job_epoch,unit,disposition,account_id),
  FOREIGN KEY(partition_no,job_id,job_epoch,unit)
    REFERENCES library.identity_epoch_foreign_follow_delivery(partition_no,job_id,job_epoch,unit),
  CHECK (blocked_home<>partition_no)
);
-- migrate:down
DROP TABLE library.identity_epoch_foreign_follow_recipient;
DROP TABLE library.identity_epoch_foreign_follow_delivery;
DROP INDEX library.identity_epoch_mapping_follow_original_dispatch;
ALTER TABLE library.identity_epoch_mapping_follow_original_handoff DROP COLUMN enrollment_xid,
  DROP COLUMN owner_eof_epoch,DROP COLUMN owner_eof_position,DROP COLUMN owner_eof_transaction_id;
ALTER TABLE library.identity_epoch_mapping_follow_cursor DROP COLUMN dispatch_after_unit;
