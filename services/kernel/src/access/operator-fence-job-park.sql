-- A renewal either invalidated the claim or will reawaken this row.
UPDATE access.operator_fence_job j
SET next_attempt=NULL, claim_id=NULL
FROM access.committed_continuation c
WHERE j.route=:route::integer AND j.continuation_id=:continuation_id::uuid AND j.claim_id=:claim_id::uuid
  AND c.route=:route::integer AND c.continuation_id=:continuation_id::uuid AND c.expires_at <= :now::timestamptz;
