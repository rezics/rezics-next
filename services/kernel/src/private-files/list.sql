SELECT f.snapshot_id AS "snapshotId", f.profile_id AS "profileId", f.kind, f.world_id AS "worldId",
       f.parent_id AS "parentId", f.size_bytes AS bytes, f.sha256, f.created_at AS "createdAt",
       f.state, f.next_chunk AS "nextChunk",
       (SELECT i.generation FROM access.private_file_identity i
        WHERE i.route=f.route AND i.account_id=f.account_id AND i.snapshot_id=f.snapshot_id) AS generation
FROM access.private_file f
WHERE f.route=$1 AND f.account_id=$2 AND NOT f.trashed
ORDER BY generation DESC LIMIT 129;
