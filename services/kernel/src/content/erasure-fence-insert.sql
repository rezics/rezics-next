INSERT INTO content.erasure_fence(route,account_id,closed_at)
VALUES (:route::integer,:account_id::uuid,NULL)
ON CONFLICT (route,account_id) DO NOTHING;
