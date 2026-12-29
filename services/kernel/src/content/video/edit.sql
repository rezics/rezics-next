UPDATE content.video_submission SET subject_id=:subject::nullable(uuid),timeline_id=:timeline::uuid,
  draft=:draft::jsonb,revision=revision+1,updated_at=:at::text::timestamptz
WHERE id=:id::uuid AND route=:route::integer;
