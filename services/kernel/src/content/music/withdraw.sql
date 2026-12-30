UPDATE content.music_submission SET deleted_at=:at::text::timestamptz
WHERE id=:id::uuid AND route=:route::integer;
