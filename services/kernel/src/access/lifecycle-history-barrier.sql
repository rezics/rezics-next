SELECT version, at::text AS at
FROM access.erasure
WHERE route = :route::integer AND account_id = :account_id::uuid
LIMIT 1 FOR SHARE;
