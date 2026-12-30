SELECT part_index,bytes FROM content.music_chunk
WHERE submission_id=:id::uuid AND part_index>=:index::integer
ORDER BY part_index LIMIT :count::integer;
