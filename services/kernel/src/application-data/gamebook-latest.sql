SELECT record_id
FROM application_data.record
WHERE route=:route AND account_id=:account_id AND app='gamebook' AND kind='head'
  AND starts_with(record_id, :catalogue::text || '/')
ORDER BY change_no DESC
LIMIT 1;
