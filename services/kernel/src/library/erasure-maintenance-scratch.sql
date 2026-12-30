-- Each arm removes its first remaining keys. Every victim is locked and joined by its full primary key.
WITH page_session AS MATERIALIZED (
  SELECT route, account_id, run_id, session_id FROM library.shelf_maintenance_session
  WHERE route=:route::integer AND account_id=:account_id::uuid
  LIMIT 20 FOR UPDATE
),
removed_session AS (
  DELETE FROM library.shelf_maintenance_session v USING page_session p
  WHERE (v.route, v.account_id, v.run_id, v.session_id)=(p.route, p.account_id, p.run_id, p.session_id)
  RETURNING true AS removed
),
page_source AS MATERIALIZED (
  SELECT route, account_id, run_id, subject_id FROM library.shelf_maintenance_source
  WHERE route=:route::integer AND account_id=:account_id::uuid
  LIMIT 20 FOR UPDATE
),
removed_source AS (
  DELETE FROM library.shelf_maintenance_source v USING page_source p
  WHERE (v.route, v.account_id, v.run_id, v.subject_id)=(p.route, p.account_id, p.run_id, p.subject_id)
  RETURNING true AS removed
),
page_head AS MATERIALIZED (
  SELECT route, account_id, run_id, subject_id FROM library.shelf_maintenance_head
  WHERE route=:route::integer AND account_id=:account_id::uuid
  LIMIT 20 FOR UPDATE
),
removed_head AS (
  DELETE FROM library.shelf_maintenance_head v USING page_head p
  WHERE (v.route, v.account_id, v.run_id, v.subject_id)=(p.route, p.account_id, p.run_id, p.subject_id)
  RETURNING true AS removed
),
page_step AS MATERIALIZED (
  SELECT route, account_id, run_id, epoch, sequence FROM library.shelf_maintenance_step
  WHERE route=:route::integer AND account_id=:account_id::uuid
  LIMIT 20 FOR UPDATE
),
removed_step AS (
  DELETE FROM library.shelf_maintenance_step v USING page_step p
  WHERE (v.route, v.account_id, v.run_id, v.epoch, v.sequence)=(p.route, p.account_id, p.run_id, p.epoch, p.sequence)
  RETURNING true AS removed
),
page_shelf_title_key AS MATERIALIZED (
  SELECT route, account_id, subject_id FROM library.shelf_title_key
  WHERE route=:route::integer AND account_id=:account_id::uuid
  LIMIT 20 FOR UPDATE
),
removed_shelf_title_key AS (
  DELETE FROM library.shelf_title_key v USING page_shelf_title_key p
  WHERE (v.route, v.account_id, v.subject_id)=(p.route, p.account_id, p.subject_id)
  RETURNING true AS removed
)
SELECT removed FROM removed_session
UNION ALL SELECT removed FROM removed_source
UNION ALL SELECT removed FROM removed_head
UNION ALL SELECT removed FROM removed_step
UNION ALL SELECT removed FROM removed_shelf_title_key;
