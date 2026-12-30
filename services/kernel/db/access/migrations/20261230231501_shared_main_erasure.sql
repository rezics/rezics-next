-- migrate:up
-- Only the private Platform service can activate receipt of Main evidence.
-- A disabled listener or code rollback must never forget an existing obligation.
CREATE TABLE access.main_erasure_receiving (
    partition_no integer PRIMARY KEY CHECK (partition_no = 0),
    singleton boolean NOT NULL,
    enrolled_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);

CREATE TABLE access.main_erasure_evidence (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    version integer NOT NULL CHECK (version = 1),
    at timestamp with time zone NOT NULL,
    receipt_id uuid NOT NULL,
    minimum_authn_epoch bigint NOT NULL CHECK (minimum_authn_epoch > 0),
    workflow_until bigint NOT NULL CHECK (workflow_until > 0),
    revision bigint NOT NULL CHECK (revision > 0),
    late_items boolean NOT NULL,
    outcomes jsonb NOT NULL CHECK (jsonb_typeof(outcomes) = 'object' AND outcomes ?&
      ARRAY['library','commerce','content','community','semantic','search','imports','shared-history','delivery']
      AND NOT outcomes ?| ARRAY['access','auth']),
    PRIMARY KEY (route, account_id),
    FOREIGN KEY (route, account_id) REFERENCES access.erasure (route, account_id)
);

CREATE FUNCTION access.guard_main_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE owner text; acknowledgement jsonb; successor jsonb;
BEGIN
  IF TG_OP<>'UPDATE' THEN
    RAISE EXCEPTION 'Main erasure evidence is permanent' USING ERRCODE='23514';
  END IF;
  IF TG_TABLE_NAME='main_erasure_receiving' THEN
    IF OLD.singleton OR NOT NEW.singleton THEN
      RAISE EXCEPTION 'Main erasure enrollment is permanent' USING ERRCODE='23514';
    END IF;
    NEW.enrolled_at := clock_timestamp();
    RETURN NEW;
  END IF;
  IF NEW.revision<=OLD.revision THEN
    RAISE EXCEPTION 'Main erasure observation out of order' USING ERRCODE='23514';
  END IF;
  IF (NEW.route,NEW.account_id,NEW.version,NEW.at,NEW.receipt_id,NEW.minimum_authn_epoch,NEW.workflow_until)
     IS DISTINCT FROM
     (OLD.route,OLD.account_id,OLD.version,OLD.at,OLD.receipt_id,OLD.minimum_authn_epoch,OLD.workflow_until) THEN
    RAISE EXCEPTION 'Main erasure barrier cannot change' USING ERRCODE='23514';
  END IF;
  FOR owner,acknowledgement IN SELECT key,value FROM jsonb_each(OLD.outcomes) LOOP
    successor := NEW.outcomes->owner;
    IF successor-'resolutions' IS DISTINCT FROM acknowledgement-'resolutions'
       OR ((successor->'resolutions') @> (acknowledgement->'resolutions')) IS NOT TRUE THEN
      RAISE EXCEPTION 'Main erasure evidence cannot regress' USING ERRCODE='23514';
    END IF;
  END LOOP;
  RETURN NEW;
END $$;

CREATE TRIGGER main_erasure_receiving_permanent BEFORE DELETE OR UPDATE ON access.main_erasure_receiving
    FOR EACH ROW EXECUTE FUNCTION access.guard_main_erasure();

CREATE TRIGGER main_erasure_evidence_permanent BEFORE DELETE OR UPDATE ON access.main_erasure_evidence
    FOR EACH ROW EXECUTE FUNCTION access.guard_main_erasure();

-- migrate:down
DO $$ BEGIN
    RAISE EXCEPTION 'Main erasure barriers and delivery evidence must survive rollback';
END $$;
