-- migrate:up
ALTER TABLE library.identity_epoch_mapping_follow_original_handoff
  ADD COLUMN owner_follow_epoch integer,
  ADD COLUMN owner_follow_position bigint,
  ADD COLUMN owner_follow_transaction_id uuid,
  ADD COLUMN owner_follow_copy_transaction_id uuid,
  ADD CONSTRAINT identity_epoch_mapping_follow_owner_shape CHECK (
    (owner_follow_epoch IS NULL AND owner_follow_position IS NULL
      AND owner_follow_transaction_id IS NULL AND owner_follow_copy_transaction_id IS NULL)
    OR (owner_follow_epoch IS NOT NULL AND owner_follow_epoch>0 AND owner_follow_position IS NOT NULL
      AND owner_follow_position>0 AND owner_follow_transaction_id IS NOT NULL
      AND owner_follow_copy_transaction_id IS NOT NULL)
  );
DROP INDEX library.identity_epoch_mapping_follow_original_dispatch;
CREATE INDEX identity_epoch_mapping_follow_original_dispatch
  ON library.identity_epoch_mapping_follow_original_handoff(partition_no,job_id,job_epoch,unit)
  WHERE owner_follow_transaction_id IS NULL;

ALTER TABLE library.identity_epoch_foreign_follow_recipient
  ADD COLUMN new_target_copy_xid xid,
  ADD COLUMN new_account_ack_epoch integer,
  ADD COLUMN new_account_ack_position bigint,
  ADD COLUMN new_account_ack_transaction_id uuid,
  ADD COLUMN new_account_ack_copy_transaction_id uuid,
  ADD CONSTRAINT identity_epoch_foreign_follow_new_ack_shape CHECK (
    (new_target_copy_xid IS NULL AND new_account_ack_epoch IS NULL AND new_account_ack_position IS NULL
      AND new_account_ack_transaction_id IS NULL AND new_account_ack_copy_transaction_id IS NULL)
    OR (disposition='NEW' AND new_target_copy_transaction_id IS NOT NULL AND new_target_copy_xid IS NOT NULL
      AND new_account_ack_epoch IS NOT NULL AND new_account_ack_epoch>0
      AND new_account_ack_position IS NOT NULL AND new_account_ack_position>0
      AND new_account_ack_transaction_id IS NOT NULL AND new_account_ack_copy_transaction_id IS NOT NULL)
  );
CREATE INDEX identity_epoch_foreign_follow_new_ack_pending
  ON library.identity_epoch_foreign_follow_recipient(partition_no,job_id,job_epoch,unit,account_id)
  WHERE disposition='NEW' AND new_account_ack_transaction_id IS NULL;

CREATE TABLE library.identity_epoch_foreign_follow_new_ack (
  partition_no integer NOT NULL,
  job_id uuid NOT NULL,
  job_epoch bigint NOT NULL CHECK(job_epoch>0),
  unit integer NOT NULL CHECK(unit>0),
  account_id uuid NOT NULL,
  binding_digest text NOT NULL CHECK(binding_digest ~ '^[0-9a-f]{64}$'),
  transaction_id uuid NOT NULL,
  PRIMARY KEY(partition_no,job_id,job_epoch,unit,binding_digest),
  CHECK (partition_no=(get_byte(uuid_send(account_id),10)*256+get_byte(uuid_send(account_id),11))/16)
);
CREATE TABLE library.identity_epoch_foreign_follow_terminal (
  partition_no integer NOT NULL,
  job_id uuid NOT NULL,
  job_epoch bigint NOT NULL CHECK(job_epoch>0),
  unit integer NOT NULL CHECK(unit>0),
  delivery_transaction_id uuid NOT NULL,
  transaction_id uuid NOT NULL,
  PRIMARY KEY(partition_no,job_id,job_epoch,unit)
);
-- migrate:down
DROP TABLE library.identity_epoch_foreign_follow_terminal;
DROP TABLE library.identity_epoch_foreign_follow_new_ack;
DROP INDEX library.identity_epoch_foreign_follow_new_ack_pending;
ALTER TABLE library.identity_epoch_foreign_follow_recipient DROP COLUMN new_target_copy_xid,
  DROP COLUMN new_account_ack_epoch,DROP COLUMN new_account_ack_position,
  DROP COLUMN new_account_ack_transaction_id,DROP COLUMN new_account_ack_copy_transaction_id;
DROP INDEX library.identity_epoch_mapping_follow_original_dispatch;
ALTER TABLE library.identity_epoch_mapping_follow_original_handoff DROP COLUMN owner_follow_epoch,
  DROP COLUMN owner_follow_position,DROP COLUMN owner_follow_transaction_id,DROP COLUMN owner_follow_copy_transaction_id;
CREATE INDEX identity_epoch_mapping_follow_original_dispatch
  ON library.identity_epoch_mapping_follow_original_handoff(partition_no,job_id,job_epoch,unit)
  WHERE NOT new_target_dispatch_complete;
