WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :address::text AS address, :realm_id::uuid AS realm_id,
         :reservation_id::uuid AS reservation_id, :at::timestamptz AS at,
         :transaction_id::uuid AS transaction_id
), changed AS (
  UPDATE community.realm_address_claim c
  SET state = 'active', expires_at = NULL, reserved_until = NULL, transaction_id = i.transaction_id
  FROM input i
  WHERE c.route = i.route AND c.normalized_address = i.address
    AND c.realm_id = i.realm_id AND c.state = 'pending'
    AND c.reservation_id = i.reservation_id AND c.expires_at > i.at
  RETURNING c.realm_id
)
SELECT realm_id AS "realmId" FROM changed
UNION ALL
SELECT c.realm_id AS "realmId"
FROM community.realm_address_claim c, input i
WHERE c.route = i.route AND c.normalized_address = i.address
  AND c.realm_id = i.realm_id AND c.state = 'active'
  AND NOT EXISTS (SELECT 1 FROM changed);
