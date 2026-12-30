UPDATE access.private_file SET trashed=true
WHERE route=$1 AND account_id=$2 AND snapshot_id=$3 AND NOT trashed AND state<>'expiring';
