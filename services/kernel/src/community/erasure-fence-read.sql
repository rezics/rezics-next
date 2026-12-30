SELECT closed_at::text AS closed_at FROM community.erasure_fence
WHERE route = :route::integer AND account_id = :account_id::uuid LIMIT 1 FOR UPDATE;
