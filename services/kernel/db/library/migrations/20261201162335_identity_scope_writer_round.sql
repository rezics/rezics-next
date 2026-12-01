-- migrate:up
CREATE TABLE library.identity_scope_writer_round (
  partition_no integer NOT NULL,
  job_id uuid NOT NULL,
  job_epoch bigint NOT NULL CHECK (job_epoch>0),
  round_id uuid NOT NULL,
  generation uuid NOT NULL,
  sequence bigint NOT NULL CHECK (sequence>0),
  ticket_digest text NOT NULL CHECK (ticket_digest ~ '^[0-9a-f]{64}$'),
  source_proof text NOT NULL CHECK (source_proof ~ '^[0-9a-f]{64}$'),
  directory_transaction_id uuid NOT NULL,
  first_apply_transaction_id uuid NOT NULL,
  state text NOT NULL CHECK (state IN ('active','withdrawing','closed')),
  transaction_id uuid NOT NULL,
  withdrawal_transaction_id uuid,
  source_release jsonb CHECK (octet_length(source_release::text)<=256),
  PRIMARY KEY (partition_no,job_id,job_epoch,round_id,generation,sequence),
  CHECK (partition_no=((get_byte(uuid_send(job_id),10)*256+get_byte(uuid_send(job_id),11)) >> 4)),
  CHECK ((state='closed')=(source_release IS NOT NULL)),
  CHECK ((state='active')=(withdrawal_transaction_id IS NULL))
);
CREATE UNIQUE INDEX identity_scope_writer_round_open
  ON library.identity_scope_writer_round(partition_no,job_id,job_epoch,generation,sequence)
  WHERE state<>'closed';

CREATE TABLE library.identity_scope_writer_round_release (
  route integer NOT NULL,
  collection_id uuid NOT NULL,
  fence_kind text GENERATED ALWAYS AS ('collection'::text) STORED,
  round_id uuid NOT NULL,
  ticket_digest text NOT NULL CHECK (ticket_digest ~ '^[0-9a-f]{64}$'),
  withdrawal_transaction_id uuid NOT NULL,
  transaction_id uuid NOT NULL,
  PRIMARY KEY (route,collection_id,round_id,ticket_digest),
  FOREIGN KEY (route,fence_kind,collection_id) REFERENCES library.native_source_fence(route,kind,owner_id) ON DELETE CASCADE
);

-- migrate:down
DROP TABLE library.identity_scope_writer_round_release;
DROP TABLE library.identity_scope_writer_round;
