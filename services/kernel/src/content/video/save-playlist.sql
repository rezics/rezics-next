INSERT INTO content.video_playlist(package_id,name,byte_count,sha256,etag)
VALUES (:id::uuid,:name::text,:size::integer,:sha256::text,:etag::text);
