-- One head for an opening reply, two for a nested reply. Take locks in key order and
-- resolve only these heads even if the Thread has a long revision history.
WITH heads AS MATERIALIZED (
  SELECT post_id, head_revision_id, security_revision::text AS security_revision, visibility
  FROM content.post
  WHERE route = :route::integer AND thread_id = :thread_id::uuid
    AND post_id IN (:opening_id::uuid, :parent_id::uuid)
    AND availability = 'available' AND visibility IN ('published', 'protected')
  ORDER BY post_id
  LIMIT 2 FOR SHARE
)
SELECT p.post_id, p.head_revision_id, p.security_revision, p.visibility
FROM heads p
JOIN LATERAL (
  SELECT r.revision_id
  FROM content.revision r
  WHERE r.route = :route::integer AND r.revision_id = p.head_revision_id
    AND r.post_id = p.post_id AND r.thread_id = :thread_id::uuid
    AND r.board_id = :board_id::uuid AND r.availability = 'available'
  LIMIT 1 FOR SHARE
) r ON true;
