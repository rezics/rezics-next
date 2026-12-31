-- The Realm and its current revision share one home. Pin only the mutable head.
SELECT h.head_revision_id
FROM community.realm h
JOIN community.realm_revision r ON r.route = h.route AND r.realm_id = h.realm_id
  AND r.revision_id = h.head_revision_id
WHERE h.route = :route::integer AND h.realm_id = :id::uuid AND h.state = 'active'
  AND h.head_revision_id = :head::uuid
  AND h.created_at <= :at::timestamptz AND r.created_at <= :at::timestamptz
LIMIT 1 FOR SHARE OF h;
