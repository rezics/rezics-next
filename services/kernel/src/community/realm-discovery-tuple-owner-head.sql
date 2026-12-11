-- Lock the exact Realm and verify that its current revision exists.
WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :realm_id::uuid AS realm_id
)
SELECT h.head_revision_id::text AS realm_revision
FROM input i
JOIN community.realm h ON h.route = i.route AND h.realm_id = i.realm_id
JOIN community.realm_revision r
  ON r.route = h.route AND r.realm_id = h.realm_id AND r.revision_id = h.head_revision_id
FOR UPDATE OF h
LIMIT 1;
