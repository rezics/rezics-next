SELECT id
FROM openings.standing
WHERE deleted_at IS NULL AND route=0 AND account_id=:account_id
  AND subject_id=:subject_id AND region_key=:region_key AND version_key=:version_key;
