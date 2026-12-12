-- The publication may no longer be the head. Probe the event revision without loading its body.
SELECT r.revision_id, rr.mode AS restriction
FROM content.revision r
JOIN content.post p ON p.route = r.route AND p.thread_id = r.thread_id AND p.post_id = r.post_id
JOIN content.thread t ON t.route = p.route AND t.thread_id = p.thread_id
LEFT JOIN content.post_revision_restriction rr
  ON rr.route = r.route AND rr.revision_id = r.revision_id AND rr.lifted_at IS NULL
WHERE r.route = :route::integer AND r.revision_id = :revision_id::uuid
  AND r.thread_id = :thread_id::uuid AND r.post_id = :post_id::uuid AND r.availability = 'available'
  AND p.visibility = 'published' AND p.availability = 'available'
  AND t.visibility IN ('published', 'protected') AND t.availability = 'available'
LIMIT 1;
