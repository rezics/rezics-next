WITH appended AS (
  INSERT INTO content.music_chunk(submission_id,part_index,bytes)
  VALUES (:id::uuid,:index::integer,decode(:base64::text,'base64'))
  RETURNING submission_id
)
UPDATE content.music_submission s SET next_index=next_index+1
FROM appended WHERE s.id=appended.submission_id AND s.route=:route::integer;
