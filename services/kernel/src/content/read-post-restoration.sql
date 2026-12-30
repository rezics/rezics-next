SELECT p.author_account_id, p.availability, trash.restore_until::text, trash.deletion_id,
       p.purge_started_at::text, p.purge_completed
FROM content.post p
LEFT JOIN core.trash_item trash ON trash.route = p.route AND trash.owner_id = p.author_account_id
  AND trash.kind = 'post' AND trash.resource_id = p.post_id::text AND trash.cleared_at IS NULL
  AND trash.deleted_at = p.deleted_at
WHERE p.route = :route::integer AND p.post_id = :post_id::uuid AND NOT p.author_erased;
