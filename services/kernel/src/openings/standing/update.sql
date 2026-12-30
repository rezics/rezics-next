UPDATE openings.standing
SET revision=revision+1, subject_id=:subject_id, region_key=:region_key, version_key=:version_key, preferences=:preferences::jsonb
WHERE deleted_at IS NULL AND route=0 AND account_id=:account_id AND id=:id AND revision=:revision
RETURNING id, revision AS version;
