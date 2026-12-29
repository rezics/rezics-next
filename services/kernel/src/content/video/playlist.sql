SELECT byte_count,sha256,etag FROM content.video_playlist WHERE package_id=:id::uuid AND name=:name::text;
