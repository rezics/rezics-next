-- Lock the immutable source before checking live status or the retained closure.
WITH bound AS MATERIALIZED (
  SELECT native_workflow_id,terminal_proof FROM content.operation
  WHERE route=:route::integer AND operation_id=:operation_id::uuid FOR UPDATE
)
SELECT content.operation_terminal(native_workflow_id,terminal_proof,false) AS terminal
FROM bound LIMIT 1;
