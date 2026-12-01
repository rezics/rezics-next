-- migrate:up
CREATE TABLE library.identity_epoch_mapping_follow_cursor (
  partition_no integer NOT NULL,
  job_id uuid NOT NULL,
  job_epoch bigint NOT NULL CHECK (job_epoch>0),
  final_unit integer NOT NULL CHECK (final_unit>0),
  completion_epoch integer NOT NULL CHECK (completion_epoch>0),
  completion_position bigint NOT NULL CHECK (completion_position>0),
  completion_transaction_id uuid NOT NULL,
  after_unit integer NOT NULL CHECK (after_unit>=0),
  active_unit integer,
  disposition text NOT NULL CHECK (disposition IN ('OLD','NEW')),
  after_partition integer CHECK (after_partition BETWEEN 0 AND 4095),
  after_account uuid,
  exhausted boolean NOT NULL,
  transaction_id uuid NOT NULL,
  PRIMARY KEY(partition_no,job_id,job_epoch),
  CHECK (partition_no=(get_byte(uuid_send(job_id),10)*256+get_byte(uuid_send(job_id),11))/16),
  CHECK (after_unit<=final_unit),
  CHECK (active_unit IS NULL OR (active_unit>after_unit AND active_unit<=final_unit)),
  CHECK ((after_partition IS NULL)=(after_account IS NULL)),
  CHECK (active_unit IS NOT NULL OR (disposition='OLD' AND after_account IS NULL)),
  CHECK (NOT exhausted OR active_unit IS NULL)
);
-- The original home is an unresolved participant until its own native recipient work settles.
CREATE TABLE library.identity_epoch_mapping_follow_original_handoff (
  partition_no integer NOT NULL,
  job_id uuid NOT NULL,
  job_epoch bigint NOT NULL CHECK (job_epoch>0),
  unit integer NOT NULL CHECK (unit>0),
  original uuid NOT NULL,
  previous_terminal uuid NOT NULL,
  terminal uuid NOT NULL,
  mapping_partition integer NOT NULL,
  mapping_epoch integer NOT NULL CHECK (mapping_epoch>0),
  mapping_position bigint NOT NULL CHECK (mapping_position>0),
  mapping_transaction_id uuid NOT NULL,
  transaction_id uuid NOT NULL,
  PRIMARY KEY(partition_no,job_id,job_epoch,unit),
  CHECK (partition_no=(get_byte(uuid_send(job_id),10)*256+get_byte(uuid_send(job_id),11))/16),
  CHECK (mapping_partition=(get_byte(uuid_send(original),10)*256+get_byte(uuid_send(original),11))/16),
  CHECK (mapping_partition<>partition_no)
);
-- migrate:down
DROP TABLE library.identity_epoch_mapping_follow_original_handoff;
DROP TABLE library.identity_epoch_mapping_follow_cursor;
