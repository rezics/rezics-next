SELECT generation::text AS generation, label_generation::text AS "labelGeneration"
FROM rating.question_lifecycle_generation
WHERE realm_id = :realm_id::uuid;
