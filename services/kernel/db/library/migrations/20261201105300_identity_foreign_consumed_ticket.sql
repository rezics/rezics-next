-- migrate:up
CREATE TABLE library.identity_epoch_foreign_consumed_ticket (
  partition_no integer NOT NULL,
  job_id uuid NOT NULL,
  job_epoch bigint NOT NULL CHECK (job_epoch > 0),
  generation uuid NOT NULL,
  sequence bigint NOT NULL CHECK (sequence > 0),
  copy_transaction_id uuid NOT NULL,
  source_finish jsonb NOT NULL CHECK (octet_length(source_finish::text)<=256),
  seal_digest text NOT NULL CHECK (seal_digest ~ '^[0-9a-f]{64}$'),
  driver_manifest_digest text NOT NULL CHECK (driver_manifest_digest ~ '^[0-9a-f]{64}$'),
  transaction_id uuid NOT NULL,
  PRIMARY KEY(partition_no,job_id,job_epoch,generation,sequence),
  CHECK (partition_no = ((get_byte(uuid_send(job_id),10)*256+get_byte(uuid_send(job_id),11)) >> 4))
);

-- migrate:down
DROP TABLE library.identity_epoch_foreign_consumed_ticket;
