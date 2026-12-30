-- migrate:up
-- No Main call from suspension or deletion. An account lock orders the last
-- possible acceptance before the tombstone. Its installation precedes cleanup.
CREATE FUNCTION platform_control.require_main_delivery() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM access.main_authority_decision WHERE pending_actor = NEW.account_id) THEN
    RAISE EXCEPTION 'Main delivery pending' USING ERRCODE = '55P03';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER main_delivery_before_erasure_completion
    BEFORE UPDATE OF completed_at ON access.erasure
    FOR EACH ROW WHEN (NEW.completed_at IS NOT NULL)
    EXECUTE FUNCTION platform_control.require_main_delivery();

-- migrate:down
DO $$ BEGIN
    RAISE EXCEPTION 'Unsettled Main decisions must continue to fence erasure';
END $$;
