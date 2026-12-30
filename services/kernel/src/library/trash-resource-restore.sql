UPDATE library.resource
SET revision=revision+1, draft=retained_draft, deletion_id=NULL, retained_draft=NULL
WHERE route=:route::integer AND account_id=:account_id::uuid AND resource_id=:id::uuid
  AND draft IS NULL AND deletion_id=:deletion_id::uuid AND revision<9007199254740991
RETURNING revision::text AS revision;
