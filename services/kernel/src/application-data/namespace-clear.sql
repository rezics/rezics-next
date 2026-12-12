WITH removed AS (
  DELETE FROM application_data.record WHERE route=$1 AND account_id=$2 AND app=$3
)
UPDATE application_data.namespace
SET generation=generation+1, change_no=0, record_count=0, used_bytes=0
WHERE route=$1 AND account_id=$2 AND app=$3;
