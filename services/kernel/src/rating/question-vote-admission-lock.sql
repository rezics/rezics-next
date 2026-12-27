SELECT q.id, q.revision
FROM rating.question q
WHERE NOT q.personal AND q.id = :question_id::uuid
FOR SHARE OF q;
