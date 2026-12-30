UPDATE content.music_submission SET state='withdrawn'
WHERE id=:id::uuid AND route=:route::integer;
