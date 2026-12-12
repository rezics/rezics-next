WITH advanced AS (
  UPDATE application_data.namespace
  SET change_no=change_no+1, record_count=$8, used_bytes=$9
  WHERE route=$1 AND account_id=$2 AND app=$3
  RETURNING route, account_id, app, change_no
)
INSERT INTO application_data.record (route, account_id, app, kind, record_id, revision, value, bytes, change_no)
SELECT route, account_id, app, $4::text, $5::text, $6::integer, $7::jsonb, $10::integer, change_no FROM advanced
ON CONFLICT (route, account_id, app, kind, record_id) DO UPDATE
SET revision=EXCLUDED.revision, value=EXCLUDED.value, bytes=EXCLUDED.bytes, change_no=EXCLUDED.change_no;
