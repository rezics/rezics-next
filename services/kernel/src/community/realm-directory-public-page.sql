SELECT route, realm_id
FROM community.realm
WHERE state = 'active' AND visibility = 'public'
  AND (route, realm_id) > (:route::integer, :id::uuid)
ORDER BY route, realm_id
LIMIT :limit::integer;
