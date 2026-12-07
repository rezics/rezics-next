-- migrate:up
CREATE TABLE semantic.relation_publication (
  partition_no integer NOT NULL CHECK (partition_no BETWEEN 0 AND 4095),
  origin_epoch integer NOT NULL CHECK (origin_epoch > 0),
  origin_position bigint NOT NULL CHECK (origin_position > 0),
  publication_id uuid NOT NULL,
  dirty_keys integer NOT NULL CHECK (dirty_keys > 0),
  origin_input jsonb,
  generation integer NOT NULL DEFAULT 1 CHECK (generation > 0),
  phase text NOT NULL DEFAULT 'queued'
    CHECK (phase IN ('queued', 'arming', 'armed', 'projected', 'settling', 'complete', 'retiring')),
  after_context uuid,
  repair_page jsonb,
  repair_exhausted boolean NOT NULL DEFAULT false,
  withdrawn_candidates uuid[] NOT NULL DEFAULT '{}',
  withdrawal jsonb,
  CHECK (after_context IS NULL OR phase IN ('projected', 'settling', 'complete')),
  CHECK (repair_page IS NULL OR (phase = 'projected' AND NOT repair_exhausted)),
  CHECK (NOT repair_exhausted OR phase IN ('projected', 'settling', 'complete')),
  CHECK (withdrawal IS NULL OR phase IN ('armed', 'projected')),
  CHECK ((origin_input IS NULL) = (phase = 'complete')),
  CHECK (origin_input IS NULL OR (jsonb_array_length(origin_input -> 'changes') = dirty_keys) IS TRUE),
  PRIMARY KEY (partition_no, origin_epoch, origin_position)
);

CREATE INDEX relation_publication_pending
  ON semantic.relation_publication (partition_no, origin_epoch, origin_position)
  WHERE phase <> 'complete';

CREATE TABLE semantic.relation_publication_delivery (
  partition_no integer NOT NULL,
  origin_epoch integer NOT NULL,
  origin_position bigint NOT NULL,
  generation integer NOT NULL CHECK (generation > 0),
  page integer NOT NULL CHECK (page >= 0),
  receiver_partition integer NOT NULL CHECK (receiver_partition BETWEEN 0 AND 4095),
  ranges jsonb NOT NULL CHECK (jsonb_typeof(ranges) = 'array' AND jsonb_array_length(ranges) BETWEEN 1 AND 100),
  arm_receipt jsonb,
  settlement_receipt jsonb,
  PRIMARY KEY (partition_no, origin_epoch, origin_position, generation, page),
  FOREIGN KEY (partition_no, origin_epoch, origin_position)
    REFERENCES semantic.relation_publication (partition_no, origin_epoch, origin_position) ON DELETE CASCADE
);

CREATE INDEX relation_publication_delivery_to_arm
  ON semantic.relation_publication_delivery (partition_no, origin_epoch, origin_position, generation, page)
  WHERE arm_receipt IS NULL;

CREATE INDEX relation_publication_delivery_to_settle
  ON semantic.relation_publication_delivery (partition_no, origin_epoch, origin_position, generation, page)
  WHERE settlement_receipt IS NULL;

CREATE TABLE semantic.relation_publication_withdrawal_receipt (
  partition_no integer NOT NULL,
  origin_epoch integer NOT NULL,
  origin_position bigint NOT NULL,
  generation integer NOT NULL CHECK (generation > 0),
  candidate_id uuid NOT NULL,
  through_context uuid NOT NULL,
  delivery_no integer NOT NULL CHECK (delivery_no >= 0),
  receiver_partition integer NOT NULL CHECK (receiver_partition BETWEEN 0 AND 4095),
  receiver_epoch integer NOT NULL CHECK (receiver_epoch > 0),
  receiver_position bigint NOT NULL CHECK (receiver_position > 0),
  receiver_transaction_id uuid NOT NULL,
  PRIMARY KEY (partition_no, origin_epoch, origin_position, generation, candidate_id, through_context, delivery_no),
  FOREIGN KEY (partition_no, origin_epoch, origin_position)
    REFERENCES semantic.relation_publication (partition_no, origin_epoch, origin_position) ON DELETE CASCADE
);

-- migrate:down
DROP TABLE semantic.relation_publication_withdrawal_receipt;
DROP TABLE semantic.relation_publication_delivery;
DROP TABLE semantic.relation_publication;
