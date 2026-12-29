UPDATE content.video_submission SET state='verifying',counts=:counts::jsonb,expires_at=NULL,
  revision=revision+1,updated_at=:at::text::timestamptz
WHERE id=:id::uuid AND route=:route::integer;
