WITH appended AS (
  INSERT INTO content.music_chunk(submission_id,part_index,object_id,sha256,size_bytes)
  VALUES (:id::uuid,:index::integer,:object::uuid,:sha256::text,:size::integer)
  RETURNING submission_id
)
UPDATE content.music_submission s SET next_index=next_index+1
FROM appended WHERE s.id=appended.submission_id AND s.route=:route::integer;
