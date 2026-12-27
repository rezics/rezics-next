SELECT c.version::text AS version,c.state::text AS state
FROM content.author_erasure_checkpoint c
JOIN content.operation o USING (route,operation_id)
WHERE c.route=:route::integer AND c.operation_id=:operation_id::uuid
  AND o.native_workflow_id=:workflow_id::text AND o.terminal_proof IS NULL
  AND o.initiator_account_id IS NOT NULL AND o.author_account_id IS NOT NULL
  AND c.restore_generation=:domain::uuid
LIMIT 1 FOR UPDATE OF c FOR SHARE OF o;
