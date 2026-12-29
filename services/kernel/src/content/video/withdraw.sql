UPDATE content.video_publication SET revision=revision+1,withdrawn_at=:at::text::timestamptz
WHERE id=:id::uuid AND revision=:revision::integer AND withdrawn_at IS NULL RETURNING id;
