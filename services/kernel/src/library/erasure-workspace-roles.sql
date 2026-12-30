-- Each arm removes its first remaining keys. Every victim is locked and joined by its full primary key.
WITH page_action AS MATERIALIZED (
  SELECT owner_id, actor_id, command_key FROM library.test_workspace_action
  WHERE actor_id=:account_id::uuid
  LIMIT 16 FOR UPDATE
),
removed_action AS (
  DELETE FROM library.test_workspace_action v USING page_action p
  WHERE (v.owner_id, v.actor_id, v.command_key)=(p.owner_id, p.actor_id, p.command_key)
  RETURNING true AS removed
),
page_curator AS MATERIALIZED (
  SELECT owner_id, member_id FROM library.test_workspace_curator
  WHERE member_id=:account_id::uuid
  LIMIT 16 FOR UPDATE
),
removed_curator AS (
  DELETE FROM library.test_workspace_curator v USING page_curator p
  WHERE (v.owner_id, v.member_id)=(p.owner_id, p.member_id)
  RETURNING true AS removed
),
page_seat AS MATERIALIZED (
  SELECT owner_id, entry_id, member_id FROM library.test_workspace_seat
  WHERE member_id=:account_id::uuid
  LIMIT 16 FOR UPDATE
),
removed_seat AS (
  DELETE FROM library.test_workspace_seat v USING page_seat p
  WHERE (v.owner_id, v.entry_id, v.member_id)=(p.owner_id, p.entry_id, p.member_id)
  RETURNING true AS removed
),
page_record AS MATERIALIZED (
  SELECT owner_id, entry_id FROM library.test_workspace_record
  WHERE created_by=:account_id::uuid
  LIMIT 16 FOR UPDATE
),
removed_record AS (
  UPDATE library.test_workspace_record v SET created_by=NULL FROM page_record p
  WHERE (v.owner_id, v.entry_id)=(p.owner_id, p.entry_id)
  RETURNING true AS removed
),
page_passage_notebook_import AS MATERIALIZED (
  SELECT route, account_id, source_account_id, catalogue_id, publication_revision_id, source_bookmark_id FROM library.passage_notebook_import
  WHERE source_account_id=:account_id::uuid
  LIMIT 16 FOR UPDATE
),
removed_passage_notebook_import AS (
  DELETE FROM library.passage_notebook_import v USING page_passage_notebook_import p
  WHERE (v.route, v.account_id, v.source_account_id, v.catalogue_id, v.publication_revision_id, v.source_bookmark_id)=(p.route, p.account_id, p.source_account_id, p.catalogue_id, p.publication_revision_id, p.source_bookmark_id)
  RETURNING true AS removed
)
SELECT removed FROM removed_action
UNION ALL SELECT removed FROM removed_curator
UNION ALL SELECT removed FROM removed_seat
UNION ALL SELECT removed FROM removed_record
UNION ALL SELECT removed FROM removed_passage_notebook_import;
