-- The Thread projection belongs to the Subject partition.
SELECT thread_id FROM content.subject_thread
WHERE route=:route::integer AND subject_id=:subject_id::uuid
  AND thread_route=:thread_route::integer AND thread_id=:thread_id::uuid
LIMIT 1;
