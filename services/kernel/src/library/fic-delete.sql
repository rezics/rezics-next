WITH removed AS (
DELETE FROM library.fic
WHERE route=:route AND account_id=:account_id AND id=:id AND revision=:revision
RETURNING *
), retained AS (
  INSERT INTO library.private_withdrawal(route, account_id, deletion_id, payload)
  SELECT route, account_id, core.register_trash(route, account_id, 'library_fic', id::text,
         NULL, :at::timestamptz, NULL), to_jsonb(removed)
  FROM removed
  RETURNING deletion_id
)
SELECT id, revision FROM removed WHERE EXISTS (SELECT 1 FROM retained);
