-- migrate:up
CREATE TABLE library.identity_epoch_early_tombstone_withdrawal (
  partition_no integer NOT NULL CHECK (partition_no BETWEEN 0 AND 4095),
  job_id uuid NOT NULL,
  job_epoch bigint NOT NULL CHECK (job_epoch > 0),
  generation uuid NOT NULL,
  sequence bigint NOT NULL CHECK (sequence > 0),
  early_transaction_id uuid NOT NULL,
  copy_transaction_id uuid NOT NULL,
  proof_digest text NOT NULL CHECK (proof_digest ~ '^[a-f0-9]{64}$'),
  transaction_id uuid NOT NULL,
  PRIMARY KEY (partition_no, job_id, job_epoch, generation, sequence),
  CHECK (partition_no <> ((get_byte(uuid_send(job_id),10)*256+get_byte(uuid_send(job_id),11)) >> 4))
);
CREATE TABLE library.identity_epoch_early_tombstone_adoption (
  partition_no integer NOT NULL,
  job_id uuid NOT NULL,
  job_epoch bigint NOT NULL CHECK (job_epoch > 0),
  generation uuid NOT NULL,
  sequence bigint NOT NULL CHECK (sequence > 0),
  early_transaction_id uuid NOT NULL,
  copy_transaction_id uuid NOT NULL,
  proof_digest text NOT NULL CHECK (proof_digest ~ '^[a-f0-9]{64}$'),
  source_partition integer NOT NULL CHECK (source_partition BETWEEN 0 AND 4095),
  source_epoch integer NOT NULL CHECK (source_epoch > 0),
  source_position bigint NOT NULL CHECK (source_position > 0),
  source_transaction_id uuid NOT NULL,
  transaction_id uuid NOT NULL,
  PRIMARY KEY (partition_no, job_id, job_epoch, generation, sequence),
  CHECK (partition_no <> source_partition),
  CHECK (partition_no = ((get_byte(uuid_send(job_id),10)*256+get_byte(uuid_send(job_id),11)) >> 4))
);
-- migrate:down
DROP TABLE library.identity_epoch_early_tombstone_adoption, library.identity_epoch_early_tombstone_withdrawal;
