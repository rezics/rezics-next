UPDATE content.thread_read_frontier SET deletion_id=:episode::uuid
WHERE route=:route::integer AND account_id=:owner::uuid AND version=:id::uuid
  AND deletion_id IS NULL
RETURNING version;
