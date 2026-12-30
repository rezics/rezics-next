SELECT kind,record_id
FROM application_data.record
WHERE route=:route AND account_id=:owner AND app=:app AND deletion_id=:episode
ORDER BY kind,record_id LIMIT 1;
