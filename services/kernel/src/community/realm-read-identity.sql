-- Same active identity and exact visible revision as realm-read.sql. A rank
-- observation needs the lifecycle even if restoration preserves the head.
WITH identity AS MATERIALIZED (
  SELECT h.route, h.realm_id, h.context_id, h.lifecycle_version, h.visibility, h.state, h.head_revision_id
  FROM community.realm h
  WHERE h.route = :route::integer AND h.realm_id = :id::uuid
    AND h.state = 'active' AND h.created_at <= :at::timestamptz
)
SELECT h.realm_id, h.context_id, h.lifecycle_version::text AS realm_version, h.visibility, h.state, h.head_revision_id
FROM identity h
JOIN community.realm_revision r
  ON r.route = h.route AND r.realm_id = h.realm_id AND r.revision_id = h.head_revision_id
WHERE r.created_at <= :at::timestamptz
LIMIT 1;
