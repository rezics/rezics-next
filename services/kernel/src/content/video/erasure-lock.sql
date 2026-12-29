SELECT id FROM content.video_submission
WHERE route=:route::integer AND id=:id::uuid FOR UPDATE;
