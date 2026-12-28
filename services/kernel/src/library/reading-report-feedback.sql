SELECT subject_id AS id, feedback
FROM library.reading_feedback
WHERE route=:route::integer AND account_id=:account_id::uuid AND subject_id=ANY(:ids::uuid[]);
