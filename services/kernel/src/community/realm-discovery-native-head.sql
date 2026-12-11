-- One unavailable Realm with no pending tuple work, at its intended native head.
WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :realm_id::uuid AS realm_id
)
SELECT h.head_revision_id AS realm_revision
FROM input i
JOIN community.realm_discovery_tuple_witness w ON w.route = i.route AND w.realm_id = i.realm_id
JOIN community.realm h ON h.route = w.route AND h.realm_id = w.realm_id
JOIN community.realm_revision r
  ON r.route = h.route AND r.realm_id = h.realm_id AND r.revision_id = h.head_revision_id
WHERE w.state = 'unavailable'
  AND NOT EXISTS (
    SELECT 1 FROM community.realm_discovery_tuple_work t
    WHERE t.route = w.route AND t.realm_id = w.realm_id
  )
LIMIT 1;
