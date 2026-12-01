-- migrate:up
ALTER TABLE library.identity_epoch_mapping_follow_original_handoff
  ADD COLUMN new_target_dispatch_complete boolean DEFAULT false
    CONSTRAINT identity_epoch_new_target_dispatch_nn NOT NULL;
DROP INDEX library.identity_epoch_mapping_follow_original_dispatch;
CREATE INDEX identity_epoch_mapping_follow_original_dispatch
  ON library.identity_epoch_mapping_follow_original_handoff(partition_no,job_id,job_epoch,unit)
  WHERE NOT new_target_dispatch_complete;

ALTER TABLE library.identity_epoch_foreign_follow_recipient
  ADD COLUMN new_account_refresh boolean DEFAULT false
    CONSTRAINT identity_epoch_new_target_account_refresh_nn NOT NULL,
  ADD COLUMN new_account_copy_xid xid,
  ADD COLUMN new_target_partition integer,
  ADD COLUMN new_target_epoch integer,
  ADD COLUMN new_target_position bigint,
  ADD COLUMN new_target_transaction_id uuid,
  ADD COLUMN new_target_copy_transaction_id uuid,
  ADD CONSTRAINT identity_epoch_foreign_follow_new_target_shape CHECK (
    (new_account_copy_xid IS NULL AND new_target_partition IS NULL AND new_target_epoch IS NULL
      AND new_target_position IS NULL AND new_target_transaction_id IS NULL
      AND new_target_copy_transaction_id IS NULL)
    OR (disposition='NEW' AND new_copy_transaction_id IS NOT NULL AND new_account_copy_xid IS NOT NULL
      AND new_target_partition IS NOT NULL AND new_target_partition BETWEEN 0 AND 4095
      AND new_target_epoch IS NOT NULL AND new_target_epoch>0
      AND new_target_position IS NOT NULL AND new_target_position>0 AND new_target_transaction_id IS NOT NULL
      AND new_target_copy_transaction_id IS NOT NULL)
  );
CREATE INDEX identity_epoch_foreign_follow_new_target_pending
  ON library.identity_epoch_foreign_follow_recipient(partition_no,job_id,job_epoch,unit,account_id)
  WHERE disposition='NEW' AND new_account_transaction_id IS NOT NULL AND new_target_transaction_id IS NULL
    AND NOT new_account_refresh;
DROP INDEX library.identity_epoch_foreign_follow_new_account_pending;
CREATE INDEX identity_epoch_foreign_follow_new_account_pending
  ON library.identity_epoch_foreign_follow_recipient(partition_no,job_id,job_epoch,unit,account_id)
  WHERE disposition='NEW' AND (new_account_transaction_id IS NULL OR new_account_refresh);

CREATE TABLE library.identity_epoch_foreign_follow_new_target (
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
DROP TABLE library.identity_epoch_foreign_follow_new_target;
DROP INDEX library.identity_epoch_foreign_follow_new_target_pending;
DROP INDEX library.identity_epoch_foreign_follow_new_account_pending;
CREATE INDEX identity_epoch_foreign_follow_new_account_pending
  ON library.identity_epoch_foreign_follow_recipient(partition_no,job_id,job_epoch,unit,account_id)
  WHERE disposition='NEW' AND new_account_transaction_id IS NULL;
ALTER TABLE library.identity_epoch_foreign_follow_recipient DROP COLUMN new_account_refresh,
  DROP COLUMN new_account_copy_xid,
  DROP COLUMN new_target_partition,DROP COLUMN new_target_epoch,DROP COLUMN new_target_position,
  DROP COLUMN new_target_transaction_id,DROP COLUMN new_target_copy_transaction_id;
DROP INDEX library.identity_epoch_mapping_follow_original_dispatch;
ALTER TABLE library.identity_epoch_mapping_follow_original_handoff DROP COLUMN new_target_dispatch_complete;
CREATE INDEX identity_epoch_mapping_follow_original_dispatch
  ON library.identity_epoch_mapping_follow_original_handoff(partition_no,job_id,job_epoch,unit)
  WHERE NOT new_account_dispatch_complete;
