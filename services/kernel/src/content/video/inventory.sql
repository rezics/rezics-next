SELECT track_id,part_index,name,byte_count,sha256,etag FROM content.video_part
WHERE package_id=:id::uuid AND (part_index,track_id) > (:idx::integer,:track::integer)
ORDER BY part_index,track_id LIMIT 129;
