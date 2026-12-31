-- A duplicate holder of an expired lease cannot replace a newer page key.
WITH finished AS (
  DELETE FROM access.operator_fence_job
  WHERE route=:route::integer AND continuation_id=:continuation_id::uuid
    AND claim_id=:claim_id::uuid AND :complete::boolean
)
UPDATE access.operator_fence_job
SET previous_page_key=:page_key::text, claim_id=NULL, next_attempt=clock_timestamp()
WHERE route=:route::integer AND continuation_id=:continuation_id::uuid AND claim_id=:claim_id::uuid AND NOT :complete::boolean;
