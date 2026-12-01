-- migrate:up
ALTER TABLE semantic.identity_scope_completion ADD COLUMN library_pending_claim_xid xid;

CREATE FUNCTION semantic.preserve_library_pending_scope_claim() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='UPDATE' AND OLD.library_pending_claim_transaction_id IS NOT NULL THEN
    IF (NEW.library_pending_claim_transaction_id,NEW.library_pending_claim_digest)
       IS DISTINCT FROM (OLD.library_pending_claim_transaction_id,OLD.library_pending_claim_digest) THEN
      RAISE EXCEPTION 'identity_scope_pending_claim_immutable' USING ERRCODE='23514';
    END IF;
    NEW.library_pending_claim_xid := COALESCE(OLD.library_pending_claim_xid,OLD.xmin);
  ELSIF NEW.library_pending_claim_transaction_id IS NOT NULL THEN
    NEW.library_pending_claim_xid := pg_current_xact_id()::xid;
  ELSE
    NEW.library_pending_claim_xid := NULL;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER identity_scope_pending_claim_provenance
BEFORE INSERT OR UPDATE ON semantic.identity_scope_completion
FOR EACH ROW EXECUTE FUNCTION semantic.preserve_library_pending_scope_claim();

-- migrate:down
DROP TRIGGER identity_scope_pending_claim_provenance ON semantic.identity_scope_completion;
DROP FUNCTION semantic.preserve_library_pending_scope_claim();
ALTER TABLE semantic.identity_scope_completion DROP COLUMN library_pending_claim_xid;
