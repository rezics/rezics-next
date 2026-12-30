UPDATE content.discussion_view
SET trashed=true, enrolled_at=NULL
WHERE route=:route::integer AND account_id=:owner::uuid AND view_id=:view_id::uuid
  AND NOT trashed AND revision=:expected::integer
RETURNING revision;
