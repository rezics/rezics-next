-- migrate:up
ALTER TABLE access.lifecycle_fence_receipt ADD COLUMN barrier_purpose text;
ALTER TABLE access.lifecycle_fence_receipt ADD CONSTRAINT lifecycle_fence_barrier_purpose
  CHECK (barrier_purpose IS NULL OR (kind='fence' AND prior_operator_account_id IS NULL
    AND barrier_purpose IN ('consent-reduction','recovery','email-change')));

-- migrate:down
-- Forward only: discarding cutover purpose can release an applying email fence.
