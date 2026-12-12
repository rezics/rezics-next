WITH saved AS (
  INSERT INTO access.private_file_chunk(route,account_id,snapshot_id,chunk_index,sha256,payload)
  VALUES ($1,$2,$3,$4,$5,$6)
  RETURNING route,account_id,snapshot_id,chunk_index
)
UPDATE access.private_file f SET next_chunk=saved.chunk_index+1,hash_state=$7 FROM saved
WHERE f.route=saved.route AND f.account_id=saved.account_id AND f.snapshot_id=saved.snapshot_id;
