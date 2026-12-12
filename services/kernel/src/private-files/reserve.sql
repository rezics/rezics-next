WITH owner AS (
  SELECT $1::integer AS route, $2::uuid AS account_id, $3::uuid AS snapshot_id
)
INSERT INTO access.private_file_identity (route,account_id,snapshot_id,generation)
SELECT o.route,o.account_id,o.snapshot_id,1+COALESCE((
  SELECT f.generation FROM access.private_file_identity f
  WHERE f.route=o.route AND f.account_id=o.account_id ORDER BY f.generation DESC LIMIT 1
),0)
FROM owner o
ON CONFLICT DO NOTHING RETURNING generation;
