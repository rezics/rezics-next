-- Each arm removes its first remaining keys. Every victim is locked and joined by its full primary key.
WITH page_issued AS MATERIALIZED (
  SELECT owner_id, entry_id FROM library.test_workspace_issued
  WHERE owner_id=:account_id::uuid
  LIMIT 16 FOR UPDATE
),
removed_issued AS (
  DELETE FROM library.test_workspace_issued v USING page_issued p
  WHERE (v.owner_id, v.entry_id)=(p.owner_id, p.entry_id)
  RETURNING true AS removed
),
page_chunk AS MATERIALIZED (
  SELECT owner_id, entry_id, sha256, byte_offset FROM library.test_workspace_chunk
  WHERE owner_id=:account_id::uuid
  LIMIT 16 FOR UPDATE
),
removed_chunk AS (
  DELETE FROM library.test_workspace_chunk v USING page_chunk p
  WHERE (v.owner_id, v.entry_id, v.sha256, v.byte_offset)=(p.owner_id, p.entry_id, p.sha256, p.byte_offset)
  RETURNING true AS removed
),
page_seat AS MATERIALIZED (
  SELECT owner_id, entry_id, member_id FROM library.test_workspace_seat
  WHERE owner_id=:account_id::uuid
  LIMIT 16 FOR UPDATE
),
removed_seat AS (
  DELETE FROM library.test_workspace_seat v USING page_seat p
  WHERE (v.owner_id, v.entry_id, v.member_id)=(p.owner_id, p.entry_id, p.member_id)
  RETURNING true AS removed
),
page_action AS MATERIALIZED (
  SELECT owner_id, actor_id, command_key FROM library.test_workspace_action
  WHERE owner_id=:account_id::uuid
  LIMIT 16 FOR UPDATE
),
removed_action AS (
  DELETE FROM library.test_workspace_action v USING page_action p
  WHERE (v.owner_id, v.actor_id, v.command_key)=(p.owner_id, p.actor_id, p.command_key)
  RETURNING true AS removed
),
page_curator AS MATERIALIZED (
  SELECT owner_id, member_id FROM library.test_workspace_curator
  WHERE owner_id=:account_id::uuid
  LIMIT 16 FOR UPDATE
),
removed_curator AS (
  DELETE FROM library.test_workspace_curator v USING page_curator p
  WHERE (v.owner_id, v.member_id)=(p.owner_id, p.member_id)
  RETURNING true AS removed
)
SELECT removed FROM removed_issued
UNION ALL SELECT removed FROM removed_chunk
UNION ALL SELECT removed FROM removed_seat
UNION ALL SELECT removed FROM removed_action
UNION ALL SELECT removed FROM removed_curator;
