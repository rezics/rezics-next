UPDATE access.private_file SET trashed=false, resumed_at=CASE WHEN state='uploading' THEN $4::timestamptz END
WHERE route=$1 AND account_id=$2 AND snapshot_id=$3 AND trashed;
