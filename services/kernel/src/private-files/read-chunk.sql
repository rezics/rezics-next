SELECT c.payload, c.sha256 FROM access.private_file_chunk c
JOIN access.private_file f USING (route,account_id,snapshot_id)
WHERE c.route=$1 AND c.account_id=$2 AND c.snapshot_id=$3 AND c.chunk_index=$4
AND NOT f.trashed AND (f.state='complete' OR ($5::boolean AND f.state='uploading'));
