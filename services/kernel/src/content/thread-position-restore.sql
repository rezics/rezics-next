UPDATE content.thread_reading_position SET deletion_id=NULL
WHERE route=:route::integer AND account_id=:owner::uuid AND row_id=:id::uuid
  AND deletion_id=:episode::uuid
RETURNING row_id;
