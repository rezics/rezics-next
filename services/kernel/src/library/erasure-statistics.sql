-- Each arm removes its first remaining keys. Every victim is locked and joined by its full primary key.
WITH page_consumption_statistics_subject AS MATERIALIZED (
  SELECT route, account_id, subject_id FROM library.consumption_statistics_subject
  WHERE route=:route::integer AND account_id=:account_id::uuid
  LIMIT 16 FOR UPDATE
),
removed_consumption_statistics_subject AS (
  DELETE FROM library.consumption_statistics_subject v USING page_consumption_statistics_subject p
  WHERE (v.route, v.account_id, v.subject_id)=(p.route, p.account_id, p.subject_id)
  RETURNING true AS removed
),
page_reported_year_subject AS MATERIALIZED (
  SELECT route, account_id, year, bucket, subject_id FROM library.reported_year_subject
  WHERE route=:route::integer AND account_id=:account_id::uuid
  LIMIT 16 FOR UPDATE
),
removed_reported_year_subject AS (
  DELETE FROM library.reported_year_subject v USING page_reported_year_subject p
  WHERE (v.route, v.account_id, v.year, v.bucket, v.subject_id)=(p.route, p.account_id, p.year, p.bucket, p.subject_id)
  RETURNING true AS removed
),
page_reported_year_bucket AS MATERIALIZED (
  SELECT route, account_id, year, bucket FROM library.reported_year_bucket
  WHERE route=:route::integer AND account_id=:account_id::uuid
  LIMIT 16 FOR UPDATE
),
removed_reported_year_bucket AS (
  DELETE FROM library.reported_year_bucket v USING page_reported_year_bucket p
  WHERE (v.route, v.account_id, v.year, v.bucket)=(p.route, p.account_id, p.year, p.bucket)
  RETURNING true AS removed
),
page_subject AS MATERIALIZED (
  SELECT route, account_id, year, profile_key, subject_id FROM library.reading_insights_subject
  WHERE route=:route::integer AND account_id=:account_id::uuid
  LIMIT 16 FOR UPDATE
),
removed_subject AS (
  DELETE FROM library.reading_insights_subject v USING page_subject p
  WHERE (v.route, v.account_id, v.year, v.profile_key, v.subject_id)=(p.route, p.account_id, p.year, p.profile_key, p.subject_id)
  RETURNING true AS removed
),
page_profile AS MATERIALIZED (
  SELECT route, account_id, year, profile_key FROM library.reading_insights_profile
  WHERE route=:route::integer AND account_id=:account_id::uuid
  LIMIT 16 FOR UPDATE
),
removed_profile AS (
  DELETE FROM library.reading_insights_profile v USING page_profile p
  WHERE (v.route, v.account_id, v.year, v.profile_key)=(p.route, p.account_id, p.year, p.profile_key)
  RETURNING true AS removed
),
page_year AS MATERIALIZED (
  SELECT route, account_id, year FROM library.reading_insights_year
  WHERE route=:route::integer AND account_id=:account_id::uuid
  LIMIT 16 FOR UPDATE
),
removed_year AS (
  DELETE FROM library.reading_insights_year v USING page_year p
  WHERE (v.route, v.account_id, v.year)=(p.route, p.account_id, p.year)
  RETURNING true AS removed
)
SELECT removed FROM removed_consumption_statistics_subject
UNION ALL SELECT removed FROM removed_reported_year_subject
UNION ALL SELECT removed FROM removed_reported_year_bucket
UNION ALL SELECT removed FROM removed_subject
UNION ALL SELECT removed FROM removed_profile
UNION ALL SELECT removed FROM removed_year;
