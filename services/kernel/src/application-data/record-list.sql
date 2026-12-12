SELECT kind, record_id AS id, revision, value, change_no::text AS change_no
FROM application_data.record AS r
WHERE route=$1 AND account_id=$2 AND app=$3 AND change_no > $4
ORDER BY r.change_no LIMIT $5;
