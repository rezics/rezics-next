-- Each arm removes its first remaining keys. Every victim is locked and joined by its full primary key.
WITH page_record AS MATERIALIZED (
  SELECT owner_id, entry_id FROM library.test_workspace_record
  WHERE owner_id=:account_id::uuid
  LIMIT 16 FOR UPDATE
),
removed_record AS (
  DELETE FROM library.test_workspace_record v USING page_record p
  WHERE (v.owner_id, v.entry_id)=(p.owner_id, p.entry_id)
  RETURNING true AS removed
)
SELECT removed FROM removed_record;
