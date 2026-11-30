-- migrate:up
ALTER TABLE community.realm_claim_request DROP CONSTRAINT realm_claim_request_state_check;
ALTER TABLE community.realm_claim_request
  ADD COLUMN withdrawn_at timestamptz,
  ADD CONSTRAINT realm_claim_request_state_check CHECK (state IN ('pending', 'approved', 'withdrawn')),
  ADD CONSTRAINT realm_claim_request_withdrawal_check CHECK (
    (state <> 'withdrawn' AND withdrawn_at IS NULL)
    OR (state = 'withdrawn' AND withdrawn_at IS NOT NULL AND isfinite(withdrawn_at) AND withdrawn_at >= requested_at)
  );
ALTER TABLE community.realm_claim_request DROP CONSTRAINT realm_claim_request_approval_check;
ALTER TABLE community.realm_claim_request ADD CONSTRAINT realm_claim_request_approval_check CHECK (
  (state <> 'approved' AND approved_at IS NULL)
  OR (state = 'approved' AND approved_at IS NOT NULL AND isfinite(approved_at) AND approved_at >= requested_at)
);

-- migrate:down
ALTER TABLE community.realm_claim_request
  DROP CONSTRAINT realm_claim_request_withdrawal_check,
  DROP CONSTRAINT realm_claim_request_approval_check,
  DROP CONSTRAINT realm_claim_request_state_check;
ALTER TABLE community.realm_claim_request
  DROP COLUMN withdrawn_at,
  ADD CONSTRAINT realm_claim_request_state_check CHECK (state IN ('pending', 'approved')),
  ADD CONSTRAINT realm_claim_request_approval_check CHECK (
    (state = 'pending' AND approved_at IS NULL)
    OR (state = 'approved' AND approved_at IS NOT NULL AND isfinite(approved_at) AND approved_at >= requested_at)
  );
