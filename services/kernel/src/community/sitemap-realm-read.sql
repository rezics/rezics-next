-- Pin the Realm before joining its exact head so revision history stays unscanned.
WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :id::uuid AS id, :at::timestamptz AS at
), realm AS MATERIALIZED (
  SELECT h.route, h.realm_id, h.head_revision_id, h.lifecycle_version, i.at
  FROM community.realm h CROSS JOIN input i
  WHERE h.route = i.route AND h.realm_id = i.id
    AND h.state = 'active' AND h.visibility = 'public' AND h.discoverability = 'listed' AND h.created_at <= i.at
)
SELECT h.head_revision_id, r.address, h.lifecycle_version::text AS realm_version,
       to_char(r.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS revision_created_at
FROM realm h
JOIN community.realm_revision r
  ON r.route = h.route AND r.realm_id = h.realm_id AND r.revision_id = h.head_revision_id
WHERE r.visibility = 'public' AND r.created_at <= h.at
LIMIT 1;
