INSERT INTO content.video_part(package_id,part_index,track_id,name,byte_count,sha256)
SELECT :id::uuid,i.idx,i.track_id,i.name,i.byte_count,i.sha256
FROM jsonb_to_recordset(:parts::jsonb) AS i(idx integer,track_id smallint,name text,byte_count integer,sha256 text)
ON CONFLICT (package_id,part_index,track_id) DO NOTHING
RETURNING byte_count;
