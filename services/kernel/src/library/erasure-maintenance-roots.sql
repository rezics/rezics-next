-- Each arm removes its first remaining keys. Every victim is locked and joined by its full primary key.
WITH page_source_jobs AS MATERIALIZED (
  SELECT route, account_id, collection_id FROM library.canonical_source_job
  WHERE route=:route::integer AND account_id=:account_id::uuid
  ORDER BY collection_id LIMIT 50 FOR UPDATE
),
removed_source_jobs AS (
  DELETE FROM library.canonical_source_job v USING page_source_jobs p
  WHERE (v.route,v.account_id,v.collection_id)=(p.route,p.account_id,p.collection_id)
  RETURNING true AS removed
),
page_shelf_title_head AS MATERIALIZED (
  SELECT route, account_id FROM library.shelf_title_head
  WHERE route=:route::integer AND account_id=:account_id::uuid
  LIMIT 1 FOR UPDATE
),
removed_shelf_title_head AS (
  DELETE FROM library.shelf_title_head v USING page_shelf_title_head p
  WHERE (v.route, v.account_id)=(p.route, p.account_id)
  RETURNING true AS removed
),
page_shelf_title_owner AS MATERIALIZED (
  SELECT route, account_id FROM library.shelf_title_owner
  WHERE route=:route::integer AND account_id=:account_id::uuid
  LIMIT 1 FOR UPDATE
),
removed_shelf_title_owner AS (
  DELETE FROM library.shelf_title_owner v USING page_shelf_title_owner p
  WHERE (v.route, v.account_id)=(p.route, p.account_id)
  RETURNING true AS removed
),
page_run AS MATERIALIZED (
  SELECT route, account_id, run_id FROM library.shelf_maintenance_run
  WHERE route=:route::integer AND account_id=:account_id::uuid
  LIMIT 48 FOR UPDATE
),
removed_run AS (
  DELETE FROM library.shelf_maintenance_run v USING page_run p
  WHERE (v.route, v.account_id, v.run_id)=(p.route, p.account_id, p.run_id)
  RETURNING true AS removed
)
SELECT removed FROM removed_source_jobs
UNION ALL SELECT removed FROM removed_shelf_title_head
UNION ALL SELECT removed FROM removed_shelf_title_owner
UNION ALL SELECT removed FROM removed_run;
