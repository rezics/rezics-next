WITH confirmed AS (
  UPDATE content.video_part SET etag=:etag::text
  WHERE package_id=:id::uuid AND name=:name::text AND etag IS NULL
  RETURNING byte_count
)
UPDATE content.video_submission s SET confirmed_parts=confirmed_parts+1, confirmed_bytes=confirmed_bytes+confirmed.byte_count
FROM confirmed WHERE s.id=:id::uuid AND s.route=:route::integer RETURNING s.id;
