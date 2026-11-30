-- migrate:up

-- Serialize the backfill and guard installation with the Work command's native fence.
LOCK TABLE core.partition IN EXCLUSIVE MODE;

CREATE TABLE community.publication_subject_handoff (
  route integer NOT NULL,
  subject_id uuid NOT NULL,
  intent_id uuid NOT NULL,
  abort_transaction_id uuid,
  abort_position bigint,
  abort_event_id uuid,
  PRIMARY KEY (route, subject_id, intent_id),
  FOREIGN KEY (route, subject_id, intent_id)
    REFERENCES community.publication_subject_reservation (route, subject_id, intent_id),
  CHECK ((abort_transaction_id IS NULL AND abort_position IS NULL AND abort_event_id IS NULL)
    OR (abort_transaction_id IS NOT NULL AND abort_position IS NOT NULL AND abort_position > 0 AND abort_event_id IS NOT NULL))
);

INSERT INTO community.publication_subject_handoff (route, subject_id, intent_id)
SELECT route, subject_id, intent_id FROM community.publication_subject_reservation WHERE dispatched_transaction_id IS NOT NULL;

CREATE INDEX publication_subject_handoff_pending_home
  ON community.publication_subject_handoff (route) WHERE abort_transaction_id IS NULL;

CREATE FUNCTION community.record_publication_subject_handoff() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='INSERT' OR OLD.dispatched_transaction_id IS NULL THEN
    INSERT INTO community.publication_subject_handoff (route, subject_id, intent_id)
    VALUES (NEW.route, NEW.subject_id, NEW.intent_id);
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER publication_subject_handoff_dispatch
AFTER INSERT OR UPDATE OF dispatched_transaction_id ON community.publication_subject_reservation
FOR EACH ROW WHEN (NEW.dispatched_transaction_id IS NOT NULL)
EXECUTE FUNCTION community.record_publication_subject_handoff();

CREATE FUNCTION community.guard_publication_subject_handoff_home() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF ROW(NEW.node, NEW.write_state, NEW.moved_to, NEW.epoch)
       IS DISTINCT FROM ROW(OLD.node, OLD.write_state, OLD.moved_to, OLD.epoch)
     AND EXISTS (SELECT 1 FROM community.publication_subject_handoff h
       WHERE h.route BETWEEN OLD.partition_no * 16 AND OLD.partition_no * 16 + 15
         AND h.abort_transaction_id IS NULL LIMIT 1) THEN
    RAISE EXCEPTION 'Community publication handoff is outstanding' USING ERRCODE='55P03';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER publication_subject_handoff_home_gate
BEFORE UPDATE OF node, write_state, moved_to, epoch ON core.partition
FOR EACH ROW EXECUTE FUNCTION community.guard_publication_subject_handoff_home();

-- migrate:down
-- Forward only. Outstanding handoffs and terminal acknowledgements retain their native custody.
