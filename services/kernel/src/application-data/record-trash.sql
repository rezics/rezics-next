UPDATE application_data.record SET deletion_id=:episode::uuid
WHERE route=:route AND account_id=:account_id AND app=:app AND kind=:kind AND record_id=:id
  AND deletion_id IS NULL AND value IS NOT NULL RETURNING revision;
