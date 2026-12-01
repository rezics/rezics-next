-- migrate:up
CREATE TABLE library.identity_epoch_admitted_directory_positive (
  partition_no integer NOT NULL,
  job_id uuid NOT NULL,
  job_epoch bigint NOT NULL CHECK (job_epoch>0),
  scope_digest text NOT NULL CHECK (scope_digest ~ '^[0-9a-f]{64}$'),
  proof jsonb NOT NULL CHECK (jsonb_typeof(proof)='object' AND octet_length(proof::text)<=4096),
  transaction_id uuid NOT NULL,
  PRIMARY KEY (partition_no,job_id,job_epoch),
  CHECK (partition_no=((get_byte(uuid_send(job_id),10)*256+get_byte(uuid_send(job_id),11)) >> 4))
);
-- migrate:down
DROP TABLE library.identity_epoch_admitted_directory_positive;
