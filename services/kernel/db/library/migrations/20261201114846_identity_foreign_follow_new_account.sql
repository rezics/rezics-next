-- migrate:up
ALTER TABLE library.identity_epoch_mapping_follow_original_handoff
  ADD COLUMN new_account_dispatch_complete boolean DEFAULT false
    CONSTRAINT identity_epoch_new_follow_dispatch_nn NOT NULL;
DROP INDEX library.identity_epoch_mapping_follow_original_dispatch;
CREATE INDEX identity_epoch_mapping_follow_original_dispatch
  ON library.identity_epoch_mapping_follow_original_handoff(partition_no,job_id,job_epoch,unit)
  WHERE NOT new_account_dispatch_complete;

ALTER TABLE library.identity_epoch_foreign_follow_recipient
  ADD COLUMN new_source_xid xid,
  ADD COLUMN new_account_partition integer,
  ADD COLUMN new_account_epoch integer,
  ADD COLUMN new_account_position bigint,
  ADD COLUMN new_account_transaction_id uuid,
  ADD COLUMN new_account_revision bigint,
  ADD COLUMN new_account_eligible boolean,
  ADD COLUMN new_copy_transaction_id uuid,
  ADD CONSTRAINT identity_epoch_foreign_follow_new_account_shape CHECK (
    (new_source_xid IS NULL AND new_account_partition IS NULL AND new_account_epoch IS NULL
      AND new_account_position IS NULL AND new_account_transaction_id IS NULL
      AND new_account_revision IS NULL AND new_account_eligible IS NULL AND new_copy_transaction_id IS NULL)
    OR (disposition='NEW' AND new_source_xid IS NOT NULL AND new_account_partition IS NOT NULL
      AND new_account_partition=(get_byte(uuid_send(account_id),10)*256+get_byte(uuid_send(account_id),11))/16
      AND new_account_epoch IS NOT NULL AND new_account_epoch>0
      AND new_account_position IS NOT NULL AND new_account_position>0 AND new_account_transaction_id IS NOT NULL
      AND new_account_revision IS NOT NULL AND new_account_revision>0 AND new_account_eligible IS NOT NULL
      AND new_copy_transaction_id IS NOT NULL)
  );
CREATE INDEX identity_epoch_foreign_follow_new_account_pending
  ON library.identity_epoch_foreign_follow_recipient(partition_no,job_id,job_epoch,unit,account_id)
  WHERE disposition='NEW' AND new_account_transaction_id IS NULL;

CREATE TABLE library.identity_epoch_foreign_follow_new_account (
  partition_no integer NOT NULL CHECK(partition_no BETWEEN 0 AND 4095),
  job_id uuid NOT NULL,
  job_epoch bigint NOT NULL CHECK(job_epoch>0),
  unit integer NOT NULL CHECK(unit>0),
  target_id uuid NOT NULL,
  binding_digest text NOT NULL CHECK(binding_digest ~ '^[0-9a-f]{64}$'),
  revision bigint NOT NULL CHECK(revision>0),
  eligible boolean NOT NULL,
  transaction_id uuid NOT NULL,
  PRIMARY KEY(partition_no,job_id,job_epoch,unit,binding_digest)
);
-- migrate:down
DROP TABLE library.identity_epoch_foreign_follow_new_account;
DROP INDEX library.identity_epoch_foreign_follow_new_account_pending;
ALTER TABLE library.identity_epoch_foreign_follow_recipient DROP COLUMN new_source_xid,
  DROP COLUMN new_account_partition,DROP COLUMN new_account_epoch,DROP COLUMN new_account_position,
  DROP COLUMN new_account_transaction_id,DROP COLUMN new_account_revision,DROP COLUMN new_account_eligible,
  DROP COLUMN new_copy_transaction_id;
DROP INDEX library.identity_epoch_mapping_follow_original_dispatch;
ALTER TABLE library.identity_epoch_mapping_follow_original_handoff DROP COLUMN new_account_dispatch_complete;
CREATE INDEX identity_epoch_mapping_follow_original_dispatch
  ON library.identity_epoch_mapping_follow_original_handoff(partition_no,job_id,job_epoch,unit)
  WHERE NOT old_target_dispatch_complete;
