-- migrate:up
-- Job-home custody of a committed foreign acceptance. The Source owns all private operands.
CREATE TABLE library.identity_epoch_foreign_receiving (
  partition_no integer NOT NULL,
  job_id uuid NOT NULL,
  job_epoch bigint NOT NULL CHECK (job_epoch > 0),
  effect_key text NOT NULL CHECK (octet_length(effect_key) BETWEEN 1 AND 256),
  receiving_partition integer NOT NULL CHECK (receiving_partition BETWEEN 0 AND 4095),
  receiving_epoch integer NOT NULL CHECK (receiving_epoch > 0),
  receiving_position bigint NOT NULL CHECK (receiving_position > 0),
  receiving_transaction_id uuid NOT NULL,
  plan_transaction_id uuid NOT NULL,
  seal_digest text NOT NULL CHECK (seal_digest ~ '^[0-9a-f]{64}$'),
  settled boolean NOT NULL DEFAULT false,
  PRIMARY KEY (partition_no, job_id, job_epoch, effect_key),
  CHECK (partition_no = ((get_byte(uuid_send(job_id),10)*256+get_byte(uuid_send(job_id),11)) >> 4)),
  CHECK (receiving_partition <> partition_no)
);

CREATE INDEX identity_epoch_foreign_receiving_pending
  ON library.identity_epoch_foreign_receiving(partition_no,job_id,job_epoch,effect_key)
  WHERE NOT settled;

-- migrate:down
DROP TABLE library.identity_epoch_foreign_receiving;
