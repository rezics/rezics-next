-- migrate:up
CREATE TABLE library.identity_epoch_directory_writer_custody (
  partition_no integer NOT NULL,
  job_id uuid NOT NULL,
  job_epoch bigint NOT NULL CHECK(job_epoch>0),
  generation uuid NOT NULL,
  sequence bigint NOT NULL CHECK(sequence>0),
  directory_transaction_id uuid NOT NULL,
  positive_ticket_transaction_id uuid NOT NULL,
  first_apply_transaction_id uuid NOT NULL,
  source_guard jsonb NOT NULL CHECK(jsonb_typeof(source_guard)='object' AND octet_length(source_guard::text)<=256),
  digest text NOT NULL CHECK(digest ~ '^[0-9a-f]{64}$'),
  transaction_id uuid NOT NULL,
  PRIMARY KEY (partition_no,job_id,job_epoch,generation),
  CHECK (partition_no=((get_byte(uuid_send(job_id),10)*256+get_byte(uuid_send(job_id),11)) >> 4))
);
-- migrate:down
DROP TABLE library.identity_epoch_directory_writer_custody;
