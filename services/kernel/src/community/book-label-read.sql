SELECT decision_id AS "decisionId", endorsed
FROM community.realm_book_label_head
WHERE route = :route::integer AND realm_id = :realm::uuid
  AND book_id = :book::uuid AND property = :property::text AND concept_id = :concept::uuid
LIMIT 1;
