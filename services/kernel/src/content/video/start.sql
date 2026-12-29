UPDATE content.video_submission SET state='uploading',plan=:plan::jsonb,
  revision=revision+1,updated_at=:at::text::timestamptz,expires_at=:expires::text::timestamptz
WHERE id=:id::uuid AND route=:route::integer;
