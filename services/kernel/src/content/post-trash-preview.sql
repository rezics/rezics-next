-- A private preview contains only the author's own head. In particular the
-- thread title can belong to a different author or a withdrawn opening.
SELECT left(r.search_text, 120) AS title, left(r.search_text, 4096) AS text,
       p.visibility = 'published' AND t.visibility = 'published' AND NOT t.interactive_pilot AS public
FROM content.post p
JOIN content.thread t ON t.route = p.route AND t.thread_id = p.thread_id
JOIN content.revision r ON r.route = p.route AND r.thread_id = p.thread_id
  AND r.post_id = p.post_id AND r.revision_id = p.head_revision_id
WHERE p.route = :route::integer AND p.post_id = :id::uuid AND p.author_account_id = :owner_id::uuid
  AND p.availability = 'erased' AND p.deleted_at = :deleted_at::timestamptz
  AND p.purge_started_at IS NULL AND NOT p.purge_completed AND NOT p.author_erased
  AND t.availability = 'available' AND r.availability = 'available'
  AND 'taken_down' NOT IN (p.visibility,t.visibility)
  AND NOT EXISTS (SELECT 1 FROM content.post_revision_restriction rr WHERE rr.route = p.route
    AND rr.revision_id = p.head_revision_id AND rr.lifted_at IS NULL)
LIMIT 1;
