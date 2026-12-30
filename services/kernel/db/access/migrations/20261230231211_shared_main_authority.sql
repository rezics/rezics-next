-- migrate:up
-- Only Platform issues decisions. The opaque binding and outcome survive delivery
-- to fence reordered first requests. A decision never contains a progress value.
CREATE TABLE access.main_authority_decision (
    partition_no integer NOT NULL CHECK (partition_no BETWEEN 0 AND 4095),
    attempt_id uuid NOT NULL,
    binding text NOT NULL CHECK (binding ~ '^[A-Za-z0-9_-]{43}$'),
    outcome text NOT NULL CHECK (outcome IN ('commit', 'deny', 'closed', 'cancel')),
    pending_actor uuid,
    CHECK (pending_actor IS NULL OR outcome = 'commit'),
    PRIMARY KEY (partition_no, attempt_id)
);
CREATE INDEX main_authority_pending ON access.main_authority_decision (pending_actor)
    WHERE pending_actor IS NOT NULL;

-- The only mutation is retirement of the temporary delivery address. The
-- outcome and its binding must still reject a delayed first request forever.
CREATE FUNCTION access.guard_main_authority() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP<>'UPDATE' OR OLD.pending_actor IS NULL OR NEW.pending_actor IS NOT NULL
     OR (NEW.partition_no,NEW.attempt_id,NEW.binding,NEW.outcome)
        IS DISTINCT FROM (OLD.partition_no,OLD.attempt_id,OLD.binding,OLD.outcome) THEN
    RAISE EXCEPTION 'Main authority decision is permanent' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER main_authority_permanent BEFORE DELETE OR UPDATE ON access.main_authority_decision
    FOR EACH ROW EXECUTE FUNCTION access.guard_main_authority();

-- migrate:down
DO $$ BEGIN
    RAISE EXCEPTION 'A Main decision cannot be forgotten on rollback';
END $$;
