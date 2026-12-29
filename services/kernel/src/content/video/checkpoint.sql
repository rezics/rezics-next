UPDATE content.video_submission SET verified_parts=:verified::integer,updated_at=:at::text::timestamptz
WHERE route=:route::integer AND id=:id::uuid AND state='verifying';
