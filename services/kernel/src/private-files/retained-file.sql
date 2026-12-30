SELECT profile_id,kind,world_id,size_bytes
FROM access.private_file
WHERE route=$1 AND account_id=$2 AND snapshot_id=$3 AND trashed;
