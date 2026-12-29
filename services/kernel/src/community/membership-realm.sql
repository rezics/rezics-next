SELECT realm_id::text AS "realmId", visibility, join_policy, discoverability,
       admission_epoch::text AS admission_epoch, ownership_state
FROM community.realm
WHERE route = :route::integer AND realm_id = :id::uuid
  AND state = 'active' AND created_at <= :at::timestamptz
FOR UPDATE;
