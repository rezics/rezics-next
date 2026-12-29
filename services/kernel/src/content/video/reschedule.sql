UPDATE content.video_job SET lease_id=NULL,attempts=attempts+1,available_at=:at::text::timestamptz
WHERE route=:route::integer AND package_id=:id::uuid AND lease_id=:lease::uuid;
