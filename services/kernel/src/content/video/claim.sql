UPDATE content.video_job SET lease_id=:lease::uuid,available_at=:expires::text::timestamptz
WHERE route=:route::integer AND package_id=:id::uuid AND available_at<=:at::text::timestamptz
RETURNING erasure_account_id,phase,attempts,progress;
