SELECT account_id, creator_credit_id, feedback->'warnings' AS warnings
FROM library.reading_feedback
WHERE route=:route AND revision=:revision AND subject_id=:subject_id
  AND shared AND creator_credit_id IS NOT NULL
LIMIT 1;
