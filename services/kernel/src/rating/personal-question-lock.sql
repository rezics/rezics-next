SELECT id FROM rating.question
WHERE personal AND owner_id = :owner_id::uuid AND id = :question_id::uuid
LIMIT 1 FOR SHARE;
