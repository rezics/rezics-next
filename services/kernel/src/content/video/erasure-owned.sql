SELECT id FROM content.video_submission
WHERE owner_id=:account::uuid AND route=:route::integer
ORDER BY id LIMIT 4;
