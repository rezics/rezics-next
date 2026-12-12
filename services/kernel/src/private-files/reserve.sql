INSERT INTO access.private_file_identity (route,account_id,snapshot_id,generation)
VALUES ($1,$2,$3,1+COALESCE((
  SELECT generation FROM access.private_file_identity
  WHERE route=$1 AND account_id=$2 ORDER BY generation DESC LIMIT 1
),0))
ON CONFLICT DO NOTHING RETURNING generation;
