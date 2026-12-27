SELECT book_id AS id, decision_id AS "decisionId"
FROM community.realm_book_label_head
WHERE route = :route::integer AND realm_id = :realm::uuid AND concept_id = :anchor::uuid
  AND property = :property::text AND endorsed AND book_id > :after::uuid
ORDER BY book_id LIMIT :limit::integer;
