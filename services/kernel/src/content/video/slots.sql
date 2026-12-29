SELECT track_id,part_index,name,byte_count,sha256,etag FROM content.video_part
WHERE package_id=:id::uuid AND name=ANY(:names::text[]);
