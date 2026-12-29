SELECT s.* FROM content.video_submission s
WHERE s.id=:id::uuid AND s.route=:route::integer FOR UPDATE;
