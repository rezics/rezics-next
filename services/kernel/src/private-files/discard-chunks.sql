DELETE FROM access.private_file_chunk
WHERE route=$1 AND account_id=$2 AND snapshot_id=$3 AND chunk_index >= $4 AND chunk_index < $5;
