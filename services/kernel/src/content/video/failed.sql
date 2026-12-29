UPDATE content.video_submission SET state='failed',failure=:reason::text,
 revision=revision+1,updated_at=:at::text::timestamptz
WHERE route=:route::integer AND id=:id::uuid AND state='verifying';
