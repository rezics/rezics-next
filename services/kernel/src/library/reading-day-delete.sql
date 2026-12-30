WITH removed AS (
DELETE FROM library.reading_day
WHERE route = :route::integer AND account_id = :account_id::uuid
  AND day = :day::text::date AND revision = :revision::uuid
RETURNING *
), retained AS (
  INSERT INTO library.private_withdrawal(route, account_id, deletion_id, payload)
  SELECT route, account_id, core.register_trash(route, account_id, 'library_reading_day', day::text,
         NULL, :at::timestamptz, NULL), to_jsonb(removed)
  FROM removed
  RETURNING deletion_id
)
SELECT revision FROM removed WHERE EXISTS (SELECT 1 FROM retained);
