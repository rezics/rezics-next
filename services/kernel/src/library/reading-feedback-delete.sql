DELETE FROM library.reading_feedback
WHERE route=:route AND account_id=:account_id AND subject_id=:subject_id AND revision=:expected
RETURNING revision;
