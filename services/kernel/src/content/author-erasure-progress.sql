-- Current authorized status can expose counters, never the private continuation.
SELECT c.state->'progress' AS progress
FROM content.operation o
JOIN content.author_erasure_checkpoint c USING (route,operation_id)
JOIN dbos.workflow_writer_fence_domain d ON d.singleton AND d.restore_generation=c.restore_generation
WHERE o.route=:route::integer AND o.operation_id=:operation_id::uuid
  AND o.native_workflow_id=:workflow_id::text AND o.terminal_proof IS NULL
LIMIT 1;
