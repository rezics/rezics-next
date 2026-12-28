UPDATE library.reading_feedback SET revision=:revision, feedback=:feedback::jsonb,
  shared=:shared, creator_credit_id=:creator_credit_id::nullable(uuid)
WHERE route=:route AND account_id=:account_id AND subject_id=:subject_id AND revision=:expected
RETURNING revision;
