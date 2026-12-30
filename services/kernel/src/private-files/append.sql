WITH saved AS (
  INSERT INTO access.private_file_chunk(route,account_id,snapshot_id,chunk_index,sha256,object_id)
  VALUES (:route::integer,:id::uuid,:snapshot::uuid,:index::integer,:sha256::text,:object::uuid)
  RETURNING route,account_id,snapshot_id,chunk_index
)
UPDATE access.private_file f SET next_chunk=saved.chunk_index+1,hash_state=:checkpoint::nullable(bytea) FROM saved
WHERE f.route=saved.route AND f.account_id=saved.account_id AND f.snapshot_id=saved.snapshot_id;
