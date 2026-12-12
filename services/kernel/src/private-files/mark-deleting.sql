UPDATE access.private_file SET state='deleting',next_chunk=$4,hash_state=NULL
WHERE route=$1 AND account_id=$2 AND snapshot_id=$3;
