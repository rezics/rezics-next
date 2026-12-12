WITH saved AS (
  INSERT INTO access.private_file_chunk(route,account_id,snapshot_id,chunk_index,sha256,payload)
  VALUES ($1,$2,$3,$4,$5,$6) RETURNING chunk_index
)
UPDATE access.private_file SET next_chunk=saved.chunk_index+1,hash_state=$7 FROM saved
WHERE route=$1 AND account_id=$2 AND snapshot_id=$3;
