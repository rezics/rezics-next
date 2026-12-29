DELETE FROM content.video_job WHERE route=:route::integer AND package_id=:id::uuid AND lease_id=:lease::uuid;
