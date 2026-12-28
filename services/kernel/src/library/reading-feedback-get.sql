SELECT subject_id, revision, feedback, shared, creator_credit_id
FROM library.reading_feedback
WHERE route=:route AND account_id=:account_id AND subject_id=:subject_id
LIMIT 1;
