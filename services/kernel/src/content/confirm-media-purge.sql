UPDATE content.media SET storage_purged=true
WHERE route=:route::integer AND media_id=:media_id::uuid
  AND NOT trashed AND (erased OR state='rejected') AND NOT storage_purged
RETURNING container_id,purpose='avatar' AS avatar;
