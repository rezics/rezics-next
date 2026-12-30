-- Only immutable opening-review identity and restoration eligibility; no revision or bytes.
-- The post and its containing thread share a route. Both probes use complete keys.
SELECT t.thread_id, t.publication_place_id, t.review_subject_id AS subject_id
FROM content.post p
JOIN core.trash_item trash ON trash.route = p.route AND trash.owner_id = p.author_account_id
  AND trash.kind = 'post' AND trash.resource_id = p.post_id::text AND trash.cleared_at IS NULL
  AND trash.deleted_at = p.deleted_at AND trash.restore_until > :at::timestamptz
JOIN content.thread t ON t.route = p.route AND t.thread_id = p.thread_id
WHERE p.route = :route::integer AND p.post_id = :post_id::uuid
  AND p.author_account_id = :author_id::uuid AND t.author_account_id = p.author_account_id
  AND t.first_post_id = p.post_id AND t.kind = 'review'
  AND t.availability = 'available' AND t.visibility <> 'taken_down'
  AND p.availability = 'erased' AND p.deleted_at IS NOT NULL AND NOT p.author_erased AND p.visibility <> 'taken_down'
  AND NOT EXISTS (SELECT 1 FROM content.post_revision_restriction rr WHERE rr.route=p.route
    AND rr.revision_id=p.head_revision_id AND rr.lifted_at IS NULL)
  AND p.purge_started_at IS NULL AND NOT p.purge_completed;
