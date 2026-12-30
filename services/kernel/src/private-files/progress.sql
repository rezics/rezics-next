SELECT state, next_chunk, size_bytes, sha256, hash_state
FROM access.private_file
WHERE route=:route::integer AND account_id=:id::uuid AND snapshot_id=:snapshot::uuid AND NOT trashed AND state<>'expiring';
