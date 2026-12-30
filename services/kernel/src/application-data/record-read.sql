SELECT kind, record_id AS id, revision, value, bytes
FROM application_data.record
WHERE deletion_id IS NULL AND route=:route AND account_id=:account_id AND app=:app AND kind=:kind AND record_id=:id LIMIT 1;
