SELECT part_index,object_id AS id,sha256,size_bytes AS size FROM content.music_chunk
WHERE submission_id=:id::uuid AND part_index>=:index::integer
ORDER BY part_index LIMIT :count::integer;
