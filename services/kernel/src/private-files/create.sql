INSERT INTO access.private_file
  (route,account_id,snapshot_id,profile_id,kind,world_id,parent_id,size_bytes,sha256,created_at,state)
VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'uploading');
