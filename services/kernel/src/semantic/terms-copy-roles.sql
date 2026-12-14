-- Look up the replaced term's original at its exact native fact key.
-- A first replacement can precede both local cleanup and packet expansion.
WITH input AS (SELECT :partition_no::integer AS partition_no, :keys::bigint[] AS keys),
roles AS (
  SELECT l.account_id,l.role FROM semantic.erasure_locator l CROSS JOIN input i
  WHERE l.partition_no=i.partition_no AND l.store='fact' AND l.record_key=ANY(i.keys)
  UNION
  SELECT r.account_id,r.role
  FROM input i JOIN semantic.fact f ON f.route/16=i.partition_no
    AND f.route BETWEEN i.partition_no*16 AND i.partition_no*16+15 AND f.erasure_key=ANY(i.keys)
  JOIN semantic.erasure_original p ON (p.partition_no,p.transaction_id)=(i.partition_no,f.recorded_transaction_id)
  CROSS JOIN LATERAL semantic.original_role_records(p) r
  WHERE r.store='fact' AND r.record_key=f.erasure_key
)
INSERT INTO semantic.erasure_source_role(partition_no,transaction_id,account_id,role)
SELECT i.partition_no,:transaction_id::uuid,r.account_id,r.role FROM input i CROSS JOIN roles r
ON CONFLICT DO NOTHING;
