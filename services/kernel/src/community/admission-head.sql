-- Release only the identity fields needed to decide how this caller may join.
WITH head AS MATERIALIZED (
  SELECT route, realm_id, head_revision_id, ownership_state, discoverability, join_policy, admission_epoch
  FROM community.realm
  WHERE route = :route::integer AND realm_id = :realm_id::uuid
    AND state = 'active' AND created_at <= :at::timestamptz
)
SELECT h.head_revision_id, h.ownership_state, h.discoverability, h.join_policy,
       h.admission_epoch::text AS admission_epoch, r.title
FROM head h
JOIN community.realm_revision r
  ON r.route = h.route AND r.realm_id = h.realm_id AND r.revision_id = h.head_revision_id
WHERE r.created_at <= :at::timestamptz
LIMIT 1;
