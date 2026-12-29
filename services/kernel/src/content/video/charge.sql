UPDATE content.video_submission
SET reserved_parts=reserved_parts+:parts::integer,reserved_bytes=reserved_bytes+:amount::integer
WHERE id=:id::uuid AND route=:route::integer;
