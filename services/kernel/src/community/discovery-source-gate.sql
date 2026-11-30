SELECT r.realm_id, r.discovery_epoch::text AS realm_epoch, r.discovery_generation::text AS generation,
       NOT EXISTS (SELECT 1 FROM community.realm_discovery_fence f
         WHERE f.route = r.route AND f.realm_id = r.realm_id AND f.realm_epoch = r.discovery_epoch
           AND f.outcome IS NULL) AS settled
FROM unnest(:routes::integer[], :ids::uuid[]) wanted(route, id)
CROSS JOIN LATERAL (
  SELECT route, realm_id, discovery_epoch, discovery_generation FROM community.realm
  WHERE route = wanted.route AND realm_id = wanted.id LIMIT 1
) r;
