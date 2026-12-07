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

CREATE INDEX inbound_link_source_rows
  ON semantic.inbound_link (source_subject_id, statement_id, erasure_key, route);
CREATE INDEX outbound_link_source_rows
  ON semantic.outbound_link (route, subject_id, statement_id, erasure_key);

CREATE TABLE semantic.relation_source_erasure_home (
  partition_no integer PRIMARY KEY CHECK (partition_no BETWEEN 0 AND 4095),
  generation bigint NOT NULL DEFAULT 0 CHECK (generation >= 0)
);

INSERT INTO semantic.relation_source_erasure_home (partition_no)
SELECT home FROM generate_series(0, 4095) AS home;

CREATE FUNCTION semantic.advance_relation_source_erasure_home() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  UPDATE semantic.relation_source_erasure_home
  SET generation = generation + 1
  WHERE partition_no = NEW.route / 16;
  RETURN NEW;
END;
$$;

CREATE TRIGGER relation_source_erasure_home
AFTER UPDATE OF erasure_private ON semantic.candidate
FOR EACH ROW WHEN (NEW.relation AND NEW.erasure_private AND NOT OLD.erasure_private)
EXECUTE FUNCTION semantic.advance_relation_source_erasure_home();

-- Compact copies hold an existing witness even on snapshots before candidate expansion.
CREATE FUNCTION semantic.relation_source_copy_allowed(source_subject uuid, statement_id uuid) RETURNS boolean
LANGUAGE plpgsql AS $$
DECLARE source_route integer;
DECLARE source_private boolean;
DECLARE home_state text;
BEGIN
  source_route := get_byte(uuid_send(source_subject), 10) * 256 + get_byte(uuid_send(source_subject), 11);
  SELECT candidate.erasure_private, home.write_state INTO source_private, home_state
  FROM semantic.candidate AS candidate
  LEFT JOIN LATERAL (
    SELECT topology.write_state FROM semantic.identity_home AS topology
    WHERE topology.partition_no = source_route / 16
    FOR SHARE OF topology NOWAIT
  ) AS home ON true
  WHERE (candidate.route, candidate.subject_id, candidate.candidate_id) = (source_route, source_subject, statement_id)
    AND candidate.relation
  FOR SHARE OF candidate NOWAIT;
  IF NOT FOUND THEN
    PERFORM FROM semantic.relation_source_erasure_home AS erasure
    WHERE erasure.partition_no = source_route / 16 FOR SHARE OF erasure NOWAIT;
    RETURN FOUND;
  END IF;
  IF home_state IS DISTINCT FROM 'active' THEN
    RAISE EXCEPTION 'Relation Source home is unavailable' USING ERRCODE = '40001';
  END IF;
  RETURN NOT source_private;
END;
$$;

CREATE TABLE semantic.relation_publication_withdrawal_receipt (
  partition_no integer NOT NULL,
  origin_epoch integer NOT NULL,
  origin_position bigint NOT NULL,
  generation integer NOT NULL CHECK (generation > 0),
  candidate_id uuid NOT NULL,
  inbound boolean NOT NULL,
  through_key bigint NOT NULL CHECK (through_key > 0),
  through_route integer NOT NULL CHECK (through_route BETWEEN 0 AND 65535),
  delivery_no integer NOT NULL CHECK (delivery_no >= 0),
  receiver_partition integer NOT NULL CHECK (receiver_partition BETWEEN 0 AND 4095),
  receiver_epoch integer NOT NULL CHECK (receiver_epoch > 0),
  receiver_position bigint NOT NULL CHECK (receiver_position > 0),
  receiver_transaction_id uuid NOT NULL,
  PRIMARY KEY (partition_no, origin_epoch, origin_position, generation, candidate_id, inbound, through_key, through_route, delivery_no),
  FOREIGN KEY (partition_no, origin_epoch, origin_position)
    REFERENCES semantic.relation_publication (partition_no, origin_epoch, origin_position) ON DELETE CASCADE
);

-- migrate:down
DROP TABLE semantic.relation_publication_withdrawal_receipt;
DROP FUNCTION semantic.relation_source_copy_allowed(uuid, uuid);
DROP TRIGGER relation_source_erasure_home ON semantic.candidate;
DROP FUNCTION semantic.advance_relation_source_erasure_home();
DROP TABLE semantic.relation_source_erasure_home;
DROP INDEX semantic.outbound_link_source_rows;
DROP INDEX semantic.inbound_link_source_rows;
DROP TABLE semantic.relation_publication_delivery;
DROP TABLE semantic.relation_publication;
