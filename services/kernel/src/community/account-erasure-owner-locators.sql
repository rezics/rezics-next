INSERT INTO community.member_locator (route, account_id, realm_route, realm_id)
SELECT :route::integer, :account_id::uuid, realm_route, realm_id
FROM unnest(:realm_routes::integer[], :realm_ids::uuid[]) AS owners(realm_route, realm_id)
ON CONFLICT DO NOTHING
RETURNING realm_id::text AS "realmId";
