INSERT INTO access.private_file
  (route,account_id,snapshot_id,profile_id,kind,world_id,parent_id,size_bytes,sha256,created_at,generation,state,saved_at,source_device,game_version,native_scope)
VALUES (:route::integer,:id::uuid,:snapshotId::uuid,:profileId::text,:kind::text,:worldId::nullable(text),
        :parentId::nullable(uuid),:bytes::bigint,:sha256::text,:now::text::timestamptz,:generation::integer, 'uploading',
        :savedAt::text::timestamptz,:sourceDevice::text,:gameVersion::nullable(text),:nativeScope::nullable(text));
