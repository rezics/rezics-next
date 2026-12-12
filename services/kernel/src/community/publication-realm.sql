SELECT realm_id
FROM community.realm r
WHERE route = :route::integer AND realm_id = :id::uuid
  AND state = 'active' AND context_id IS NOT NULL
  AND created_at <= :at::timestamptz;
