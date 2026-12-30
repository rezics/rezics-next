SELECT record_id
FROM application_data.record
WHERE deletion_id IS NULL AND route=:route AND account_id=:account_id AND app='gamebook' AND kind='head'
  AND split_part(record_id, '/', 1)=:catalogue::text
ORDER BY change_no DESC
LIMIT 1;
