WITH old AS MATERIALIZED (
  SELECT route,account_id,snapshot_id,next_chunk FROM access.private_file
  WHERE route=:route::integer AND account_id=:owner::uuid AND snapshot_id=:id::uuid
    AND state IN ('uploading','expiring') AND NOT trashed AND COALESCE(resumed_at,created_at)<:before::text::timestamptz FOR UPDATE
), removed AS (
  DELETE FROM access.private_file_chunk c USING old o
  WHERE c.route=o.route AND c.account_id=o.account_id AND c.snapshot_id=o.snapshot_id
    AND c.chunk_index>=greatest(o.next_chunk-64,0) AND c.chunk_index<o.next_chunk
), progress AS (
  UPDATE access.private_file f SET state='expiring',hash_state=NULL,next_chunk=o.next_chunk-64
  FROM old o WHERE f.route=o.route AND f.account_id=o.account_id AND f.snapshot_id=o.snapshot_id AND o.next_chunk>64
)
DELETE FROM access.private_file f USING old o
WHERE f.route=o.route AND f.account_id=o.account_id AND f.snapshot_id=o.snapshot_id AND o.next_chunk<=64;
