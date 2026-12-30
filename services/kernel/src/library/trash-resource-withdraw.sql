UPDATE library.resource
SET revision=revision+1, retained_draft=draft, draft=NULL, deletion_id=:deletion_id::uuid
WHERE route=:route::integer AND account_id=:account_id::uuid AND resource_id=:id::uuid
  AND draft IS NOT NULL AND revision=:expected::text::bigint
RETURNING revision::text AS revision;
