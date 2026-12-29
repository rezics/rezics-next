SELECT input.track_id,last_part.part_index
FROM unnest(:tracks::integer[]) AS input(track_id)
LEFT JOIN LATERAL (
  SELECT part_index FROM content.video_part
  WHERE package_id=:id::uuid AND track_id=input.track_id ORDER BY part_index DESC LIMIT 1
) AS last_part ON true;
