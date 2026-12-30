SELECT thread_id,post_id,include_post
FROM content.thread_read_frontier
WHERE route=:route::integer AND account_id=:owner::uuid AND version=:id::uuid
  AND deletion_id=:episode::uuid
LIMIT 1;
