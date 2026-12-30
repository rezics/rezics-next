SELECT kind, record_id AS id, revision, value, change_no::text AS change_no
FROM application_data.record AS r
WHERE deletion_id IS NULL AND route=:route AND account_id=:account_id AND app=:app AND change_no > :after
ORDER BY r.change_no LIMIT :limit;
