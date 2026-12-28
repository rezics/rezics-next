WITH appended AS (
  INSERT INTO rating.question_label_revision (question_id, revision, label, author_id, changed_at)
  VALUES (:question_id::uuid, :revision::integer, :label::text, :author_id::uuid, :at::timestamptz)
  RETURNING question_id, revision, label
), advanced AS (
  UPDATE rating.question_label_head h
  SET revision = a.revision, label = a.label
  FROM appended a WHERE h.question_id = a.question_id
  RETURNING h.realm_id, h.selectable
)
-- A moved key can cross a reader's name frontier in either direction.
-- UUID-ordered directories retain their independent lifecycle generation.
INSERT INTO rating.question_lifecycle_generation (realm_id, generation, label_generation)
SELECT realm_id, 0, 1 FROM advanced WHERE selectable
ON CONFLICT (realm_id) DO UPDATE
SET label_generation = rating.question_lifecycle_generation.label_generation + 1;
