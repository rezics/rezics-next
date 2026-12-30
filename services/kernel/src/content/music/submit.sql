UPDATE content.music_submission SET details=:details::jsonb,state='pending'
WHERE id=:id::uuid AND route=:route::integer;
