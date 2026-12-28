INSERT INTO library.reading_feedback (route, account_id, subject_id, revision, feedback, shared, creator_credit_id)
VALUES (:route, :account_id, :subject_id, :revision, :feedback::jsonb, :shared, :creator_credit_id::nullable(uuid))
ON CONFLICT (route, account_id, subject_id) DO NOTHING
RETURNING revision;
