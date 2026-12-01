-- migrate:up
-- This negative evidence is independent of the ordinary consumed Source prefix.
-- Only native receipt locators and digests are retained, without owner or Source payloads.
CREATE TABLE library.identity_epoch_tombstone_ticket (
  partition_no integer NOT NULL,
  job_id uuid NOT NULL,
  job_epoch bigint NOT NULL CHECK (job_epoch>0),
  generation uuid NOT NULL,
  sequence bigint NOT NULL CHECK (sequence>0),
  copy_transaction_id uuid NOT NULL,
  source_finish jsonb NOT NULL CHECK (octet_length(source_finish::text)<=256),
  tombstone_fence jsonb NOT NULL CHECK (octet_length(tombstone_fence::text)<=256),
  scope_version bigint NOT NULL CHECK (scope_version>0),
  seal_digest text NOT NULL CHECK (seal_digest ~ '^[0-9a-f]{64}$'),
  driver_manifest_digest text NOT NULL CHECK (driver_manifest_digest ~ '^[0-9a-f]{64}$'),
  proof_digest text NOT NULL CHECK (proof_digest ~ '^[0-9a-f]{64}$'),
  transaction_id uuid NOT NULL,
  PRIMARY KEY(partition_no,job_id,job_epoch,generation,sequence),
  CHECK (partition_no=((get_byte(uuid_send(job_id),10)*256+get_byte(uuid_send(job_id),11)) >> 4))
);

-- migrate:down
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM library.identity_epoch_tombstone_ticket) THEN
    RAISE EXCEPTION 'Library identity tombstone ticket custody must be retained';
  END IF;
END;
$$;
DROP TABLE library.identity_epoch_tombstone_ticket;
