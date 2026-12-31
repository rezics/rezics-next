SELECT purge_started_at::text, purge_completed,
       purge_after_at::text AS after_at, purge_after_revision_id AS after_id
FROM content.post
WHERE route = :route::integer AND post_id = :post_id::uuid AND availability = 'erased'
LIMIT 1;
