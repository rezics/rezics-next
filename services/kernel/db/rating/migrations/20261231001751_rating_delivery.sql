-- migrate:up
-- Defer native completion against the original consumer. The queue stores only
-- source coordinates and bounded progress. Existing deliveries are untouched.
CREATE TABLE rating.delivery_lane (
  partition_no integer NOT NULL CHECK (partition_no BETWEEN 0 AND 4095),
  consumer text COLLATE "C" NOT NULL CHECK (consumer IN (
    'rating_aggregate','rating_population_total','rating_public_figure',
    'rating_voter_realms','rating_voter_eligibility','rating_segment_job','rating_subject_merge_job'
  )),
  lease uuid,
  next_run timestamptz DEFAULT clock_timestamp(),
  PRIMARY KEY (partition_no, consumer),
  CONSTRAINT delivery_lane_lease CHECK (lease IS NULL OR next_run IS NOT NULL)
);

CREATE INDEX delivery_lane_due ON rating.delivery_lane (next_run, partition_no, consumer)
  WHERE next_run IS NOT NULL;

CREATE TABLE rating.delivery (
  partition_no integer NOT NULL,
  position bigint NOT NULL,
  event_seq integer NOT NULL,
  consumer text COLLATE "C" NOT NULL,
  epoch integer NOT NULL CHECK (epoch > 0),
  event_id uuid NOT NULL,
  progress jsonb CHECK (jsonb_typeof(progress)='object' AND octet_length(progress::text)<=8192),
  PRIMARY KEY (partition_no, position, event_seq, consumer),
  CONSTRAINT delivery_schedule FOREIGN KEY (partition_no, consumer)
    REFERENCES rating.delivery_lane (partition_no, consumer),
  CONSTRAINT delivery_original FOREIGN KEY (partition_no, position, event_seq, consumer)
    REFERENCES core.history_event_consumer (partition_no, position, event_seq, consumer)
);

CREATE INDEX delivery_head ON rating.delivery (partition_no, consumer, position, event_seq);

-- One pending Global vote at most per redirected target. A fresh marker has
-- no lower bound. A finished marker survives a lost reply until delivery ACK.
CREATE TABLE rating.merge_anchor (
  route integer NOT NULL,
  target_id uuid NOT NULL,
  population_id uuid NOT NULL CHECK (population_id = '00000000-0000-8000-8000-000000000000'),
  partition_no integer NOT NULL,
  position bigint NOT NULL,
  event_seq integer NOT NULL,
  consumer text COLLATE "C" NOT NULL CHECK (consumer = 'rating_subject_merge_job'),
  token uuid NOT NULL DEFAULT gen_random_uuid(),
  revision bigint NOT NULL DEFAULT 1 CHECK (revision > 0),
  voter_id uuid,
  question_id uuid,
  done boolean NOT NULL DEFAULT false,
  PRIMARY KEY (route, target_id),
  CONSTRAINT merge_anchor_route CHECK (route = get_byte(uuid_send(target_id), 10)*256 + get_byte(uuid_send(target_id), 11)),
  CONSTRAINT merge_anchor_slot UNIQUE (partition_no, position, event_seq, consumer),
  CONSTRAINT merge_anchor_delivery FOREIGN KEY (partition_no, position, event_seq, consumer)
    REFERENCES rating.delivery (partition_no, position, event_seq, consumer) ON DELETE CASCADE,
  CONSTRAINT merge_anchor_pair CHECK ((voter_id IS NULL) = (question_id IS NULL)),
  CONSTRAINT merge_anchor_phase CHECK ((voter_id IS NULL) = (done OR revision = 1)),
  CONSTRAINT merge_anchor_original FOREIGN KEY (route, question_id, population_id, target_id, voter_id)
    REFERENCES rating.population_vote (route, question_id, population_id, target_id, voter_id)
);

-- Ordinary removal and erasure use the same indexed handoff. Never walk a
-- target prefix or retain a copy of the deleted account in the checkpoint.
CREATE FUNCTION rating.advance_deleted_merge_anchor() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog'
    AS $$
DECLARE successor record;
BEGIN
  PERFORM 1 FROM rating.merge_anchor a
   WHERE a.route=OLD.route AND a.target_id=OLD.target_id
     AND (a.voter_id,a.question_id)=(OLD.voter_id,OLD.question_id)
   FOR UPDATE;
  IF NOT FOUND THEN RETURN OLD; END IF;
  SELECT v.voter_id,v.question_id INTO successor FROM rating.population_vote v
   WHERE v.route=OLD.route AND v.population_id=OLD.population_id AND v.target_id=OLD.target_id
     AND (v.voter_id,v.question_id)>(OLD.voter_id,OLD.question_id)
   ORDER BY v.voter_id,v.question_id LIMIT 1 FOR KEY SHARE;
  UPDATE rating.merge_anchor SET voter_id=successor.voter_id, question_id=successor.question_id,
    done=successor.voter_id IS NULL, revision=revision+1
   WHERE route=OLD.route AND target_id=OLD.target_id;
  RETURN OLD;
END $$;

CREATE TRIGGER advance_deleted_merge_anchor BEFORE DELETE ON rating.population_vote
  FOR EACH ROW WHEN (OLD.population_id='00000000-0000-8000-8000-000000000000')
  EXECUTE FUNCTION rating.advance_deleted_merge_anchor();

-- migrate:down
LOCK TABLE rating.delivery IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
  IF EXISTS(SELECT FROM rating.delivery) THEN
    RAISE EXCEPTION 'Drain pending native Rating deliveries before downgrade';
  END IF;
END $$;
DROP TRIGGER advance_deleted_merge_anchor ON rating.population_vote;
DROP FUNCTION rating.advance_deleted_merge_anchor();
DROP TABLE rating.merge_anchor;
DROP TABLE rating.delivery;
DROP TABLE rating.delivery_lane;
