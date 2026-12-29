UPDATE content.video_publication SET withdrawn_at=:at::text::timestamptz,revision=revision+1
WHERE package_id=:id::uuid AND withdrawn_at IS NULL;
