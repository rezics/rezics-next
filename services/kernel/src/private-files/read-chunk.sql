SELECT c.object_id AS id,c.sha256,least(524288,f.size_bytes-c.chunk_index::bigint*524288)::integer AS size
FROM access.private_file_chunk c JOIN access.private_file f USING (route,account_id,snapshot_id)
WHERE c.route=:route::integer AND c.account_id=:id::uuid AND c.snapshot_id=:snapshot::uuid
  AND NOT f.trashed AND c.chunk_index=:index::integer AND (f.state='complete' OR (:retry::boolean AND f.state='uploading'));
