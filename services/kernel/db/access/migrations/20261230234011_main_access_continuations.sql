-- migrate:up
-- Main owns these schedulers. Platform advances the same originals from its
-- local effects relay. Never copy handles, account IDs, cursors or approvals.
CREATE UNIQUE INDEX organization_close_receipt ON access.organization_close (route, receipt_id);

CREATE TABLE access.organization_close_job (
    route integer NOT NULL,
    receipt_id uuid NOT NULL,
    next_attempt timestamp with time zone NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (route, receipt_id),
    FOREIGN KEY (route, receipt_id) REFERENCES access.organization_close (route, receipt_id) ON DELETE CASCADE
);

CREATE INDEX organization_close_job_due
    ON access.organization_close_job (next_attempt, route, receipt_id);

-- The original advances step only after every release has committed. Its
-- transaction schedules the next page or removes the last lease, even when
-- the caller loses the commit reply or recovery runs outside the service.
CREATE FUNCTION access.schedule_organization_close() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NEW.complete THEN
    IF TG_OP='UPDATE' THEN
      DELETE FROM access.organization_close_job WHERE route=NEW.route AND receipt_id=NEW.receipt_id;
    END IF;
  ELSE
    INSERT INTO access.organization_close_job(route,receipt_id) VALUES (NEW.route,NEW.receipt_id)
      ON CONFLICT (route,receipt_id) DO UPDATE SET next_attempt=excluded.next_attempt;
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER organization_close_scheduled AFTER INSERT OR UPDATE OF step, complete ON access.organization_close
    FOR EACH ROW EXECUTE FUNCTION access.schedule_organization_close();

CREATE TABLE access.operator_fence_job (
    route integer NOT NULL,
    continuation_id uuid NOT NULL,
    previous_page_key text CHECK (previous_page_key ~ '^[0-9a-f]{64}$'),
    claim_id uuid,
    next_attempt timestamp with time zone DEFAULT clock_timestamp(),
    PRIMARY KEY (route, continuation_id),
    FOREIGN KEY (route, continuation_id) REFERENCES access.committed_continuation (route, continuation_id) ON DELETE CASCADE
);

CREATE INDEX operator_fence_job_due
    ON access.operator_fence_job (next_attempt, route, continuation_id) WHERE next_attempt IS NOT NULL;

-- Enroll only a native suspension or reinstatement. An expired root parks
-- until the original renewal command extends it. A renewal can invalidate
-- an outstanding lease, but cannot create a job for a finished root.
CREATE FUNCTION access.schedule_operator_fence() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    IF EXISTS (
      SELECT FROM jsonb_array_elements(NEW.allowlist) entry
       WHERE entry->>'step' IN ('operator-responsibility-page','operator-unfence-page')
         AND entry->>'target'=NEW.account_id::text
    ) THEN
      INSERT INTO access.operator_fence_job(route,continuation_id) VALUES (NEW.route,NEW.continuation_id);
    END IF;
  ELSIF NEW.expires_at>OLD.expires_at THEN
    UPDATE access.operator_fence_job SET claim_id=NULL,next_attempt=clock_timestamp()
       WHERE route=NEW.route AND continuation_id=NEW.continuation_id;
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER operator_fence_scheduled AFTER INSERT OR UPDATE OF expires_at ON access.committed_continuation
    FOR EACH ROW EXECUTE FUNCTION access.schedule_operator_fence();

-- migrate:down
DO $$ BEGIN
    RAISE EXCEPTION 'Pending native continuation pages must survive code rollback';
END $$;
