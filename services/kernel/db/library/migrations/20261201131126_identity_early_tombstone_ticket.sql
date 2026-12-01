-- migrate:up
CREATE TABLE library.identity_epoch_early_tombstone_ticket (
  partition_no integer NOT NULL,
  job_id uuid NOT NULL,
  job_epoch bigint NOT NULL CHECK(job_epoch>0),
  generation uuid NOT NULL,
  sequence bigint NOT NULL CHECK(sequence>0),
  copy_transaction_id uuid NOT NULL,
  disposition text NOT NULL CHECK(disposition IN ('tombstone-wins','seal-wins')),
  proof jsonb NOT NULL CHECK(jsonb_typeof(proof)='object' AND octet_length(proof::text)<=4096),
  transaction_id uuid NOT NULL,
  PRIMARY KEY (partition_no,job_id,job_epoch,generation,sequence),
  CHECK (partition_no=((get_byte(uuid_send(job_id),10)*256+get_byte(uuid_send(job_id),11)) >> 4))
);
-- migrate:down
DROP TABLE library.identity_epoch_early_tombstone_ticket;
