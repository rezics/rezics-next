DELETE FROM content.video_part p USING (
 SELECT track_id,part_index FROM content.video_part WHERE package_id=:id::uuid ORDER BY part_index,track_id LIMIT 256
) batch WHERE p.package_id=:id AND p.track_id=batch.track_id AND p.part_index=batch.part_index;
