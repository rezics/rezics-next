UPDATE content.thread_read_frontier SET deletion_id=NULL,version=gen_random_uuid()
WHERE route=:route::integer AND account_id=:owner::uuid AND version=:id::uuid
  AND deletion_id=:episode::uuid
RETURNING version;
