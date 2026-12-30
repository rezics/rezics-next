SELECT thread_id,post_id FROM content.thread_reading_position
WHERE route=:route::integer AND account_id=:owner::uuid AND row_id=:id::uuid
  AND deletion_id=:episode::uuid
LIMIT 1;
