-- The permanent operation constraint binds this workflow ID to the complete source tuple.
INSERT INTO content.author_erasure_checkpoint(route,operation_id,restore_generation,state)
SELECT o.route,o.operation_id,:domain::uuid,:state::jsonb
FROM content.operation o
WHERE o.route=:route::integer AND o.operation_id=:operation_id::uuid
  AND o.native_workflow_id=:workflow_id::text AND o.terminal_proof IS NULL
  AND o.initiator_account_id IS NOT NULL AND o.author_account_id IS NOT NULL
ON CONFLICT (route,operation_id) DO NOTHING;
