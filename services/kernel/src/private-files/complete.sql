UPDATE access.private_file SET state='complete'
WHERE route=$1 AND account_id=$2 AND snapshot_id=$3;
