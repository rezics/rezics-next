-- This marker shares the command that verifies Source and receives the Access ACK.
WITH received AS (
  UPDATE search.erasure_progress SET acked=true,due_at=NULL,attempt=NULL
  WHERE partition_no=:home::integer AND account_id=:account_id::uuid
    AND version=:version::integer AND at=:at::text::timestamptz
    AND phase='done' AND source_complete AND personal_complete
    AND frontier=:receipt::text AND ever_applied=:applied::boolean
  RETURNING true AS acknowledged
)
SELECT acknowledged FROM received LIMIT 1;
