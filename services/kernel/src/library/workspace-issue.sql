-- The owner must retain ID uniqueness after an independent actor's action receipt is erased.
WITH issued AS (
  INSERT INTO library.test_workspace_issued(owner_id,entry_id)
  VALUES(:owner_id::uuid,:entry_id::uuid) ON CONFLICT DO NOTHING RETURNING entry_id
)
SELECT entry_id FROM issued LIMIT 1;
