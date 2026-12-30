SELECT state, next_chunk, size_bytes, sha256, hash_state
FROM access.private_file WHERE route=$1 AND account_id=$2 AND snapshot_id=$3 AND NOT trashed AND state<>'expiring' FOR UPDATE;
