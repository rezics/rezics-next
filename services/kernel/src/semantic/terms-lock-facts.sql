-- Keep the same writer fence and bounds as change-current-facts without
-- publishing a Subject update when this edit replaces as many facts as it adds.
SELECT current_facts
FROM semantic.subject
WHERE route=:route::integer AND subject_id=:subject_id::uuid AND current_facts BETWEEN 0 AND 512
LIMIT 1 FOR NO KEY UPDATE;
