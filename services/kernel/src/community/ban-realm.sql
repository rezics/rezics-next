SELECT realm_id::text AS "realmId", visibility, join_policy
FROM community.realm
WHERE route = :route::integer AND realm_id = :realm_id::uuid
  AND state = 'active' AND created_at <= :at::timestamptz;
