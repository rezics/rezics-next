-- migrate:up

ALTER TABLE community.publication_intent
  ADD COLUMN adopted_transaction_id uuid,
  ADD COLUMN adopted_publication_id uuid,
  ADD COLUMN adopted_dispatch_transaction_id uuid,
  ADD CONSTRAINT publication_intent_terminal_choice CHECK (
    num_nonnulls(adopted_transaction_id, adopted_publication_id, adopted_dispatch_transaction_id) = 0
    OR (aborted_transaction_id IS NULL
      AND num_nonnulls(adopted_transaction_id, adopted_publication_id, adopted_dispatch_transaction_id) = 3
      AND route = get_byte(uuid_send(adopted_publication_id), 10) * 256 + get_byte(uuid_send(adopted_publication_id), 11))
  );
CREATE UNIQUE INDEX publication_intent_adopted_publication
  ON community.publication_intent (route, adopted_publication_id) WHERE adopted_publication_id IS NOT NULL;

ALTER TABLE community.publication_subject_handoff RENAME COLUMN abort_transaction_id TO terminal_transaction_id;
ALTER TABLE community.publication_subject_handoff RENAME COLUMN abort_position TO terminal_position;
ALTER TABLE community.publication_subject_handoff RENAME COLUMN abort_event_id TO terminal_event_id;
ALTER TABLE community.publication_subject_handoff
  ADD COLUMN terminal_publication_id uuid,
  ADD CONSTRAINT publication_subject_handoff_terminal_route CHECK (
    terminal_publication_id IS NULL OR (terminal_transaction_id IS NOT NULL
      AND substring(uuid_send(terminal_publication_id), 11, 2) = substring(uuid_send(intent_id), 11, 2))
  );

CREATE OR REPLACE FUNCTION community.guard_publication_subject_handoff_home() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF ROW(NEW.node, NEW.write_state, NEW.moved_to, NEW.epoch)
       IS DISTINCT FROM ROW(OLD.node, OLD.write_state, OLD.moved_to, OLD.epoch)
     AND EXISTS (SELECT 1 FROM community.publication_subject_handoff h
       WHERE h.route BETWEEN OLD.partition_no * 16 AND OLD.partition_no * 16 + 15
         AND h.terminal_transaction_id IS NULL LIMIT 1) THEN
    RAISE EXCEPTION 'Community publication handoff is outstanding' USING ERRCODE='55P03';
  END IF;
  RETURN NEW;
END;
$$;

-- migrate:down
-- Forward only. Realm terminal decisions and receiving Work receipts remain durable.
