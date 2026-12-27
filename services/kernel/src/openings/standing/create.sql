INSERT INTO openings.standing (account_id, id, subject_id, region_key, version_key, preferences)
VALUES (:account_id, :id, :subject_id, :region_key, :version_key, :preferences::jsonb)
ON CONFLICT ON CONSTRAINT standing_target DO NOTHING
RETURNING id, revision AS version;
