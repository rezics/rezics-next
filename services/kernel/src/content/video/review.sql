UPDATE content.video_submission SET review=:decision::text,reviewed_by=:reviewer::uuid,reason=:reason::text,
  reviewed_at=:at::text::timestamptz,revision=revision+1,updated_at=:at::text::timestamptz
WHERE id=:id::uuid AND route=:route::integer;
