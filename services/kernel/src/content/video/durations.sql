SELECT duration FROM content.video_part WHERE package_id=:id::uuid AND track_id=:track::integer
 AND part_index>0 ORDER BY part_index LIMIT 32768;
