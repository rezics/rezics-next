SELECT q.grain, s.type
FROM rating.question AS q
JOIN semantic.subject AS s ON s.route = :route::integer AND s.subject_id = :subject_id::uuid
WHERE q.id = :question_id::uuid AND NOT q.personal
LIMIT 1;
