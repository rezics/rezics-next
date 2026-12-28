SELECT realm_id, publication_id
FROM community.publication_head
WHERE subject_id = :subject::uuid AND verdict = 'adopt'
  AND route BETWEEN :firstRoute::integer AND :lastRoute::integer
  AND (route, realm_id) > (:afterRoute::integer, :afterRealm::uuid)
ORDER BY route, realm_id
LIMIT 21;
