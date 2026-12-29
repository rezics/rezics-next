UPDATE content.video_publication SET withdrawn_at=:at::text::timestamptz,revision=revision+1
WHERE subject_id=:subject::uuid AND package_id=:id::uuid AND withdrawn_at IS NULL
  AND (ends_at IS NULL OR ends_at>:at::text::timestamptz);
