UPDATE access.external_identity SET source_id=NULL, linked_at=NULL, version=:version::uuid
WHERE route=:route::integer AND account_id=:account_id::uuid AND provider=:provider::text
  AND version=:previous::uuid AND source_id IS NOT NULL
RETURNING version;
