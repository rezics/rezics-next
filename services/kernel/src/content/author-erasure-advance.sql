UPDATE content.author_erasure_checkpoint
SET version=version+1,state=:state::jsonb
WHERE route=:route::integer AND operation_id=:operation_id::uuid
  AND version=:version::bigint AND restore_generation=:domain::uuid
RETURNING version::text AS version;
