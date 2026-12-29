UPDATE content.video_submission SET revision=revision+1,updated_at=:at::text::timestamptz,suspended=:suspended::boolean
WHERE route=:route::integer AND id=:id::uuid;
