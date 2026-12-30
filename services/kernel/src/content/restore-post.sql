UPDATE content.post p SET availability = 'available', deleted_at = NULL,
  security_revision = security_revision + 1
WHERE p.route = :route::integer AND p.post_id = :post_id::uuid
  AND p.author_account_id = :author_id::uuid AND p.availability = 'erased'
  AND p.deleted_at IS NOT NULL AND NOT p.author_erased AND p.visibility <> 'taken_down'
  AND NOT EXISTS (SELECT 1 FROM content.post_revision_restriction rr WHERE rr.route=p.route
    AND rr.revision_id=p.head_revision_id AND rr.lifted_at IS NULL)
  AND p.purge_started_at IS NULL AND NOT p.purge_completed
  AND EXISTS (SELECT 1 FROM content.thread t WHERE t.route = p.route AND t.thread_id = p.thread_id
    AND t.availability = 'available' AND t.visibility <> 'taken_down')
  AND EXISTS (SELECT 1 FROM content.revision r WHERE r.route = p.route
    AND r.post_id = p.post_id AND r.revision_id = p.head_revision_id
    AND r.availability = 'available')
RETURNING p.thread_id, p.security_revision::text;
