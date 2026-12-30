-- Each arm removes its first remaining keys. Every victim is locked and joined by its full primary key.
WITH page_current_progress_owner AS MATERIALIZED (
  SELECT route, account_id FROM library.reading_insights_current_progress_owner
  WHERE route=:route::integer AND account_id=:account_id::uuid
  LIMIT 1 FOR UPDATE
),
removed_current_progress_owner AS (
  DELETE FROM library.reading_insights_current_progress_owner v USING page_current_progress_owner p
  WHERE (v.route, v.account_id)=(p.route, p.account_id)
  RETURNING true AS removed
),
page_assessment_owner AS MATERIALIZED (
  SELECT route, account_id FROM library.reading_insights_assessment_owner
  WHERE route=:route::integer AND account_id=:account_id::uuid
  LIMIT 1 FOR UPDATE
),
removed_assessment_owner AS (
  DELETE FROM library.reading_insights_assessment_owner v USING page_assessment_owner p
  WHERE (v.route, v.account_id)=(p.route, p.account_id)
  RETURNING true AS removed
),
page_owner AS MATERIALIZED (
  SELECT route, account_id FROM library.reading_insights_owner
  WHERE route=:route::integer AND account_id=:account_id::uuid
  LIMIT 1 FOR UPDATE
),
removed_owner AS (
  DELETE FROM library.reading_insights_owner v USING page_owner p
  WHERE (v.route, v.account_id)=(p.route, p.account_id)
  RETURNING true AS removed
),
page_reported_year_owner AS MATERIALIZED (
  SELECT route, account_id FROM library.reported_year_owner
  WHERE route=:route::integer AND account_id=:account_id::uuid
  LIMIT 1 FOR UPDATE
),
removed_reported_year_owner AS (
  DELETE FROM library.reported_year_owner v USING page_reported_year_owner p
  WHERE (v.route, v.account_id)=(p.route, p.account_id)
  RETURNING true AS removed
),
page_consumption_statistics_owner AS MATERIALIZED (
  SELECT route, account_id FROM library.consumption_statistics_owner
  WHERE route=:route::integer AND account_id=:account_id::uuid
  LIMIT 1 FOR UPDATE
),
removed_consumption_statistics_owner AS (
  DELETE FROM library.consumption_statistics_owner v USING page_consumption_statistics_owner p
  WHERE (v.route, v.account_id)=(p.route, p.account_id)
  RETURNING true AS removed
)
SELECT removed FROM removed_current_progress_owner
UNION ALL SELECT removed FROM removed_assessment_owner
UNION ALL SELECT removed FROM removed_owner
UNION ALL SELECT removed FROM removed_reported_year_owner
UNION ALL SELECT removed FROM removed_consumption_statistics_owner;
