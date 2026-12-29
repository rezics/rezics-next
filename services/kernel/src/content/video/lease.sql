SELECT package_id FROM content.video_job
WHERE route=:route::integer AND package_id=:id::uuid AND lease_id=:lease::uuid
 AND available_at>:at::text::timestamptz FOR UPDATE;
