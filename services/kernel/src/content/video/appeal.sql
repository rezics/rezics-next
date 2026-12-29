UPDATE content.video_submission SET review='appealed',appealed=true,appeal=:reason::text,revision=revision+1,updated_at=:at::text::timestamptz
WHERE route=:route::integer AND id=:id::uuid;
