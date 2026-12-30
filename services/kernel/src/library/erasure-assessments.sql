-- Each arm removes its first remaining keys. Every victim is locked and joined by its full primary key.
WITH page_current_progress_value AS MATERIALIZED (
  SELECT route, session_id, scope, meaning FROM library.reading_insights_current_progress_value
  WHERE route=:route::integer AND account_id=:account_id::uuid
  LIMIT 16 FOR UPDATE
),
removed_current_progress_value AS (
  DELETE FROM library.reading_insights_current_progress_value v USING page_current_progress_value p
  WHERE (v.route, v.session_id, v.scope, v.meaning)=(p.route, p.session_id, p.scope, p.meaning)
  RETURNING true AS removed
),
page_current_progress_session AS MATERIALIZED (
  SELECT route, session_id FROM library.reading_insights_current_progress_session
  WHERE route=:route::integer AND account_id=:account_id::uuid
  LIMIT 16 FOR UPDATE
),
removed_current_progress_session AS (
  DELETE FROM library.reading_insights_current_progress_session v USING page_current_progress_session p
  WHERE (v.route, v.session_id)=(p.route, p.session_id)
  RETURNING true AS removed
),
page_current_progress_group AS MATERIALIZED (
  SELECT route, account_id, scope, meaning FROM library.reading_insights_current_progress_group
  WHERE route=:route::integer AND account_id=:account_id::uuid
  LIMIT 16 FOR UPDATE
),
removed_current_progress_group AS (
  DELETE FROM library.reading_insights_current_progress_group v USING page_current_progress_group p
  WHERE (v.route, v.account_id, v.scope, v.meaning)=(p.route, p.account_id, p.scope, p.meaning)
  RETURNING true AS removed
),
page_current_progress_scope AS MATERIALIZED (
  SELECT route, account_id, scope FROM library.reading_insights_current_progress_scope
  WHERE route=:route::integer AND account_id=:account_id::uuid
  LIMIT 16 FOR UPDATE
),
removed_current_progress_scope AS (
  DELETE FROM library.reading_insights_current_progress_scope v USING page_current_progress_scope p
  WHERE (v.route, v.account_id, v.scope)=(p.route, p.account_id, p.scope)
  RETURNING true AS removed
),
page_assessment_value AS MATERIALIZED (
  SELECT route, account_id, meaning_revision, units FROM library.reading_insights_assessment_value
  WHERE route=:route::integer AND account_id=:account_id::uuid
  LIMIT 16 FOR UPDATE
),
removed_assessment_value AS (
  DELETE FROM library.reading_insights_assessment_value v USING page_assessment_value p
  WHERE (v.route, v.account_id, v.meaning_revision, v.units)=(p.route, p.account_id, p.meaning_revision, p.units)
  RETURNING true AS removed
),
page_assessment_revision AS MATERIALIZED (
  SELECT route, account_id, meaning_revision FROM library.reading_insights_assessment_revision
  WHERE route=:route::integer AND account_id=:account_id::uuid
  LIMIT 16 FOR UPDATE
),
removed_assessment_revision AS (
  DELETE FROM library.reading_insights_assessment_revision v USING page_assessment_revision p
  WHERE (v.route, v.account_id, v.meaning_revision)=(p.route, p.account_id, p.meaning_revision)
  RETURNING true AS removed
)
SELECT removed FROM removed_current_progress_value
UNION ALL SELECT removed FROM removed_current_progress_session
UNION ALL SELECT removed FROM removed_current_progress_group
UNION ALL SELECT removed FROM removed_current_progress_scope
UNION ALL SELECT removed FROM removed_assessment_value
UNION ALL SELECT removed FROM removed_assessment_revision;
