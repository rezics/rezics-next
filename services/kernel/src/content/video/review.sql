WITH accepted AS (
  DELETE FROM content.video_job WHERE package_id=:id::uuid AND route=:route::integer
    AND phase='expire' AND :decision::text='approved'
)
UPDATE content.video_submission SET review=:decision::text,reviewed_by=:reviewer::uuid,reason=:reason::text,
  gallery_holder_type=:gallery_type::nullable(text),gallery_purpose=:gallery_purpose::nullable(text),
  expires_at=CASE WHEN :decision='approved' THEN NULL ELSE expires_at END,
  reviewed_at=:at::text::timestamptz,revision=revision+1,updated_at=:at::text::timestamptz
WHERE id=:id::uuid AND route=:route::integer;
