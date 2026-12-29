INSERT INTO content.video_job(package_id,route,phase,available_at,progress)
VALUES (:id::uuid,:route::integer,:phase::text,:at::text::timestamptz,:progress::jsonb)
ON CONFLICT (package_id) DO UPDATE SET phase=EXCLUDED.phase,available_at=EXCLUDED.available_at,
  lease_id=NULL,attempts=0,progress=EXCLUDED.progress;
