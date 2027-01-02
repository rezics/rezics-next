-- A duplicate holder of an expired lease cannot replace a newer page key.
WITH finished AS (
  DELETE FROM access.operator_fence_job
  WHERE route=:route::integer AND continuation_id=:continuation_id::uuid
    AND claim_id=:claim_id::uuid AND :complete::boolean
  RETURNING route,continuation_id
), terminal AS (
  INSERT INTO access.governance_delivery(route,transaction_id,continuation_id)
  SELECT c.route,c.barrier_transaction_id,c.continuation_id
  FROM finished JOIN access.committed_continuation c USING (route,continuation_id)
)
UPDATE access.operator_fence_job
SET previous_page_key=:page_key::text, claim_id=NULL, next_attempt=clock_timestamp()
WHERE route=:route::integer AND continuation_id=:continuation_id::uuid AND claim_id=:claim_id::uuid AND NOT :complete::boolean;
