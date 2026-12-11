WITH wanted AS MATERIALIZED (
  SELECT route, address, realm_id
  FROM unnest(:routes::integer[], :addresses::text[], :realm_ids::uuid[]) AS input(route, address, realm_id)
)
SELECT wanted.realm_id AS requested_realm_id, wanted.address,
       claim.realm_id AS claimed_realm_id
FROM wanted
JOIN community.realm_address_claim claim
  ON claim.route = wanted.route
 AND claim.normalized_address = wanted.address
 AND claim.state = 'active';
