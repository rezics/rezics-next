SELECT snapshot_id AS "snapshotId", profile_id AS "profileId", kind, world_id AS "worldId",
       parent_id AS "parentId", size_bytes AS bytes, sha256, created_at AS "createdAt",
       native_scope AS "nativeScope", saved_at AS "savedAt", source_device AS "sourceDevice", game_version AS "gameVersion",
       state, next_chunk AS "nextChunk", generation
FROM access.private_file
WHERE route=:route::integer AND account_id=:id::uuid AND NOT trashed AND state<>'expiring' AND generation<=:before::integer
ORDER BY generation DESC LIMIT 129;
