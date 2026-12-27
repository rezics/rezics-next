SELECT concept_id AS id, decision_id AS "decisionId"
FROM community.realm_book_label_head
WHERE route = :route::integer AND realm_id = :realm::uuid AND book_id = :anchor::uuid
  AND property = :property::text AND endorsed AND concept_id > :after::uuid
ORDER BY concept_id LIMIT :limit::integer;
