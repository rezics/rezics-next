-- migrate:up
-- Offer events address one creator-home offer. Published identity jobs address
-- one or two ordered terminal directories, reconstructed from Semantic on each page.
CREATE TABLE commerce.subject_offer_work (
  partition_no integer NOT NULL CHECK (partition_no BETWEEN 0 AND 4095),
  source_id uuid NOT NULL,
  identity_epoch bigint NOT NULL CHECK (identity_epoch >= 0),
  wake_position bigint NOT NULL CHECK (wake_position > 0),
  terminal_slot integer NOT NULL DEFAULT 0 CHECK (terminal_slot BETWEEN 0 AND 1),
  after_offer uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000',
  next_run timestamptz NOT NULL DEFAULT statement_timestamp(),
  lease uuid,
  wait_step integer NOT NULL DEFAULT 0 CHECK (wait_step BETWEEN 0 AND 9),
  PRIMARY KEY (partition_no, source_id, identity_epoch),
  CHECK (partition_no = ((get_byte(uuid_send(source_id),10) * 256 + get_byte(uuid_send(source_id),11)) >> 4)),
  CHECK (identity_epoch > 0 OR (terminal_slot = 0 AND after_offer = '00000000-0000-0000-0000-000000000000'))
);

CREATE INDEX subject_offer_work_due ON commerce.subject_offer_work(next_run, partition_no, source_id, identity_epoch);

-- migrate:down
DROP TABLE commerce.subject_offer_work;
