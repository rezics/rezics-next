-- Serialize reservations only. A stale continuation rolls back this upsert.
WITH locked AS (
  INSERT INTO content.classification_sweep (scope) VALUES (:scope::uuid)
  ON CONFLICT (scope) DO UPDATE SET scope = EXCLUDED.scope
  RETURNING pass_id, after_thread, after_board, through_thread
)
SELECT pass_id, after_thread, after_board, through_thread FROM locked LIMIT 1;
