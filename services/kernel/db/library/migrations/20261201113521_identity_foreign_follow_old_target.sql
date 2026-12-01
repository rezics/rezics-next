-- migrate:up
ALTER TABLE library.identity_epoch_mapping_follow_original_handoff
  ADD COLUMN old_target_dispatch_complete boolean DEFAULT false
    CONSTRAINT identity_epoch_old_follow_dispatch_nn NOT NULL;
DROP INDEX library.identity_epoch_mapping_follow_original_dispatch;
CREATE INDEX identity_epoch_mapping_follow_original_dispatch
  ON library.identity_epoch_mapping_follow_original_handoff(partition_no,job_id,job_epoch,unit)
  WHERE NOT old_target_dispatch_complete;

ALTER TABLE library.identity_epoch_foreign_follow_recipient
  ADD COLUMN source_xid xid,
  ADD COLUMN old_target_partition integer,
  ADD COLUMN old_target_epoch integer,
  ADD COLUMN old_target_position bigint,
  ADD COLUMN old_target_transaction_id uuid,
  ADD COLUMN old_copy_transaction_id uuid,
  ADD CONSTRAINT identity_epoch_foreign_follow_old_target_shape CHECK (
    (source_xid IS NULL AND old_target_partition IS NULL AND old_target_epoch IS NULL
      AND old_target_position IS NULL AND old_target_transaction_id IS NULL AND old_copy_transaction_id IS NULL)
    OR (disposition='OLD' AND source_xid IS NOT NULL AND old_target_partition IS NOT NULL
      AND old_target_partition BETWEEN 0 AND 4095 AND old_target_epoch IS NOT NULL AND old_target_epoch>0
      AND old_target_position IS NOT NULL AND old_target_position>0 AND old_target_transaction_id IS NOT NULL
      AND old_copy_transaction_id IS NOT NULL)
  );
CREATE INDEX identity_epoch_foreign_follow_old_pending
  ON library.identity_epoch_foreign_follow_recipient(partition_no,job_id,job_epoch,unit,account_id)
  WHERE disposition='OLD' AND old_target_transaction_id IS NULL;

CREATE TABLE library.identity_epoch_foreign_follow_old_target (
  partition_no integer NOT NULL,
  job_id uuid NOT NULL,
  job_epoch bigint NOT NULL CHECK(job_epoch>0),
  unit integer NOT NULL CHECK(unit>0),
  target_id uuid NOT NULL,
  binding_digest text NOT NULL CHECK(binding_digest ~ '^[0-9a-f]{64}$'),
  transaction_id uuid NOT NULL,
  PRIMARY KEY(partition_no,job_id,job_epoch,unit,binding_digest),
  CHECK (partition_no=(get_byte(uuid_send(target_id),10)*256+get_byte(uuid_send(target_id),11))/16)
);
-- migrate:down
DROP INDEX library.identity_epoch_mapping_follow_original_dispatch;
ALTER TABLE library.identity_epoch_mapping_follow_original_handoff DROP COLUMN old_target_dispatch_complete;
CREATE INDEX identity_epoch_mapping_follow_original_dispatch
  ON library.identity_epoch_mapping_follow_original_handoff(partition_no,job_id,job_epoch,unit)
  WHERE owner_eof_transaction_id IS NULL;
DROP TABLE library.identity_epoch_foreign_follow_old_target;
DROP INDEX library.identity_epoch_foreign_follow_old_pending;
ALTER TABLE library.identity_epoch_foreign_follow_recipient DROP COLUMN source_xid,
  DROP COLUMN old_target_partition,DROP COLUMN old_target_epoch,DROP COLUMN old_target_position,
  DROP COLUMN old_target_transaction_id,DROP COLUMN old_copy_transaction_id;
