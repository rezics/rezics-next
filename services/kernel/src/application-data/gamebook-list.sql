SELECT record_id, revision, value, change_no::text AS position
FROM application_data.record
WHERE deletion_id IS NULL AND route=:route AND account_id=:account_id AND app='gamebook' AND kind='head'
  AND change_no < :before::text::bigint
ORDER BY change_no DESC
LIMIT 9;
