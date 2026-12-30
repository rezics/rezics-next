SELECT row_id,post_id FROM content.thread_reading_position
WHERE route=:route::integer AND account_id=:owner::uuid AND thread_id=:thread_id::uuid
  AND deletion_id IS NULL
LIMIT 1 FOR UPDATE;
