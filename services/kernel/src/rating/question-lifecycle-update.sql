WITH changed AS (
  INSERT INTO rating.question_lifecycle(question_id, revision, state)
  VALUES (:question_id::uuid, :revision::integer, :state::text)
  ON CONFLICT (question_id) DO UPDATE
  SET revision = EXCLUDED.revision, state = EXCLUDED.state
  WHERE rating.question_lifecycle.revision = :expected_revision::integer
  RETURNING question_id, revision, state
), indexed AS (
  UPDATE rating.question_label_head h
  SET selectable = (changed.state = 'active')
  FROM changed WHERE h.question_id = changed.question_id
  RETURNING changed.revision, changed.state
)
SELECT revision, state FROM indexed LIMIT 1;
