-- migrate:up
-- Protect old Platform writers too. Account-only installations never enroll.
-- Existing writers must lock this same row before a first completion. The
-- first activation waits for them, then permanently records its own time.
INSERT INTO access.main_erasure_receiving(partition_no,singleton) VALUES (0,false);

CREATE FUNCTION platform_control.require_main_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE enrolled boolean;
BEGIN
  SELECT singleton INTO STRICT enrolled FROM access.main_erasure_receiving WHERE partition_no=0 FOR SHARE;
  IF enrolled AND NOT EXISTS (
       SELECT 1 FROM access.main_erasure_evidence d
       JOIN access.auth_erasure_obligation o USING (route,account_id,version,at,receipt_id,minimum_authn_epoch)
       WHERE d.route=NEW.route AND d.account_id=NEW.account_id AND d.version=NEW.version AND d.at=NEW.at AND NOT d.late_items
     ) THEN
    RAISE EXCEPTION 'Main erasure evidence pending' USING ERRCODE='55P03';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER main_evidence_before_erasure_completion
    BEFORE UPDATE OF completed_at ON access.erasure
    FOR EACH ROW WHEN (OLD.completed_at IS NULL AND NEW.completed_at IS NOT NULL)
    EXECUTE FUNCTION platform_control.require_main_erasure();

-- Pin the issuer's original receipt at the destructive boundary too. An old
-- worker may still be consulting the local Community acknowledgement.
CREATE FUNCTION platform_control.retain_main_fence() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE enrolled boolean;
BEGIN
  SELECT singleton INTO STRICT enrolled FROM access.main_erasure_receiving WHERE partition_no=0 FOR SHARE;
  IF enrolled AND EXISTS (
    SELECT FROM access.erasure e
    WHERE e.route=OLD.route AND e.account_id=OLD.account_id AND e.completed_at IS NULL
      AND NOT EXISTS (
        SELECT FROM access.main_erasure_evidence d
        JOIN access.auth_erasure_obligation o USING (route,account_id,version,at,receipt_id,minimum_authn_epoch)
        WHERE d.route=e.route AND d.account_id=e.account_id AND d.version=e.version AND d.at=e.at
          AND d.receipt_id=OLD.receipt_id AND d.minimum_authn_epoch=OLD.minimum_authn_epoch AND NOT d.late_items
      )
  ) THEN
    RAISE EXCEPTION 'Main tombstone transfer pending' USING ERRCODE='55P03';
  END IF;
  RETURN OLD;
END $$;

CREATE TRIGGER access_main_before_receipt_retirement
    BEFORE DELETE ON access.lifecycle_fence_receipt
    FOR EACH ROW WHEN (OLD.kind='tombstone')
    EXECUTE FUNCTION platform_control.retain_main_fence();

-- migrate:down
DO $$ BEGIN
    RAISE EXCEPTION 'Main erasure evidence must continue to fence completion';
END $$;
