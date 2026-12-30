INSERT INTO openings.standing (account_id, id, subject_id, region_key, version_key, preferences)
VALUES (:account_id, :id, :subject_id, :region_key, :version_key, :preferences::jsonb)
ON CONFLICT (route,account_id,subject_id,region_key,version_key) WHERE deleted_at IS NULL DO NOTHING
RETURNING id, revision AS version;
