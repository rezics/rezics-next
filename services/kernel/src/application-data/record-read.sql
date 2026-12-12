SELECT kind, record_id AS id, revision, value, bytes
FROM application_data.record
WHERE route=$1 AND account_id=$2 AND app=$3 AND kind=$4 AND record_id=$5;
