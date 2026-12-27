-- migrate:up
-- Private bounded Content continuation. Native scheduling and outcomes stay in Work.
CREATE TABLE content.author_erasure_checkpoint (
    route integer NOT NULL,
    operation_id uuid NOT NULL,
    restore_generation uuid NOT NULL,
    version bigint DEFAULT 0 NOT NULL,
    state jsonb NOT NULL,
    CONSTRAINT author_erasure_checkpoint_state_check CHECK ((octet_length((state)::text) <= 16384)),
    PRIMARY KEY (route, operation_id)
);

CREATE FUNCTION content.discard_author_erasure_checkpoint() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  -- Operation identity admits these transitions only after native terminal proof.
  IF NEW.terminal_proof IS NOT NULL OR NEW.initiator_account_id IS NULL OR NEW.author_account_id IS NULL THEN
    DELETE FROM content.author_erasure_checkpoint WHERE route=OLD.route AND operation_id=OLD.operation_id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER operation_discard_checkpoint AFTER UPDATE OF terminal_proof, initiator_account_id, author_account_id ON content.operation FOR EACH ROW EXECUTE FUNCTION content.discard_author_erasure_checkpoint();

-- migrate:down
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM content.author_erasure_checkpoint) THEN
    RAISE EXCEPTION 'Active erasure checkpoints cannot be discarded';
  END IF;
END $$;
DROP TRIGGER operation_discard_checkpoint ON content.operation;
DROP FUNCTION content.discard_author_erasure_checkpoint();
DROP TABLE content.author_erasure_checkpoint;
