INSERT INTO community.erasure_fence(route,account_id)
VALUES (:route::integer, :account_id::uuid)
ON CONFLICT (route,account_id) DO NOTHING;
