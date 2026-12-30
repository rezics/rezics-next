UPDATE content.thread_reading_position SET deletion_id=:episode::uuid
WHERE route=:route::integer AND account_id=:owner::uuid AND row_id=:id::uuid
  AND deletion_id IS NULL
RETURNING row_id;
