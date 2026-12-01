-- migrate:up
ALTER TABLE semantic.identity_scope_completion
  ADD COLUMN library_pending_claim_digest text,
  ADD COLUMN library_pending_claim_transaction_id uuid,
  ADD CONSTRAINT identity_scope_completion_library_pending_claim_check CHECK (
    (library_pending_claim_digest IS NULL AND library_pending_claim_transaction_id IS NULL)
    OR (library_pending_claim_digest IS NOT NULL AND library_pending_claim_transaction_id IS NOT NULL
        AND library_pending_claim_digest ~ '^[0-9a-f]{64}$')
  );

-- migrate:down
ALTER TABLE semantic.identity_scope_completion
  DROP COLUMN library_pending_claim_digest,
  DROP COLUMN library_pending_claim_transaction_id;
