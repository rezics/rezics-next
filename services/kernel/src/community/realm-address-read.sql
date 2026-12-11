SELECT realm_id AS "realmId", state
FROM community.realm_address_claim
WHERE route = :route AND normalized_address = :address AND state = 'active';
