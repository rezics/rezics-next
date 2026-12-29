UPDATE content.video_part p SET duration=v.seconds
FROM jsonb_to_recordset(:entries::jsonb) AS v(track integer,idx integer,seconds double precision)
WHERE package_id=:id::uuid AND track_id=v.track AND part_index=v.idx;
