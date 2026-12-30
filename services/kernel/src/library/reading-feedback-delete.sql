WITH removed AS (
DELETE FROM library.reading_feedback
WHERE route=:route AND account_id=:account_id AND subject_id=:subject_id AND revision=:expected
RETURNING *
), retained AS (
  INSERT INTO library.private_withdrawal(route, account_id, deletion_id, payload)
  SELECT route, account_id, core.register_trash(route, account_id, 'library_reading_feedback', subject_id::text,
         NULL, :at::timestamptz, NULL), to_jsonb(removed)
  FROM removed
  RETURNING deletion_id
)
SELECT revision FROM removed WHERE EXISTS (SELECT 1 FROM retained);
