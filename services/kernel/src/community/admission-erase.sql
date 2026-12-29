DELETE FROM community.realm_admission
WHERE route = :owner_route::integer AND realm_id = :owner_id::uuid
  AND account_id = :account_id::uuid AND admission_id = :key::uuid;
