SELECT generation, change_no::text AS change_no, record_count, used_bytes
FROM application_data.namespace
WHERE route=$1 AND account_id=$2 AND app=$3;
