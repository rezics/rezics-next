-- A same-revision repair can insert behind a reader's frontier. A retry after
-- commit and before source acknowledgement changes no directory rows.
WITH closed AS (
  DELETE FROM content.classification_pending
  WHERE route = :route::integer AND board_id = :board_id::uuid AND thread_id = :thread_id::uuid AND NOT source
  RETURNING route, board_id, dirty
)
INSERT INTO content.classification_generation (route, board_id)
SELECT route, board_id FROM closed WHERE dirty
ON CONFLICT (route, board_id) DO UPDATE SET generation = EXCLUDED.generation;
