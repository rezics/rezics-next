SELECT generation, change_no::text AS change_no, record_count, used_bytes
FROM application_data.namespace
WHERE route=:route AND account_id=:account_id AND app=:app;
