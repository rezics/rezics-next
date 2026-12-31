-- A lease only schedules work. Reopen completed prefixes after a routing
-- generation change without searching through the up-to-date account set.
WITH due AS MATERIALIZED (
  SELECT route, voter_id, page_id
  FROM rating.erasure_page
  WHERE terminal AND role_due IS NOT NULL AND role_due <= statement_timestamp()
  ORDER BY role_due, route, voter_id, page_id
  LIMIT 1 FOR UPDATE SKIP LOCKED
), stale AS MATERIALIZED (
  SELECT route, voter_id, page_id
  FROM rating.erasure_page
  WHERE terminal AND role_due IS NULL
    AND role_generation < (SELECT generation FROM core.history_family_domain WHERE singleton)
  ORDER BY role_generation, route, voter_id, page_id
  LIMIT 1 FOR UPDATE SKIP LOCKED
), reopened AS (
  -- Keep the recovery tail moving even while fresh work is continuously due.
  UPDATE rating.erasure_page p SET role_due=statement_timestamp()
  FROM stale s WHERE EXISTS(SELECT FROM due)
    AND (p.route,p.voter_id,p.page_id)=(s.route,s.voter_id,s.page_id)
), claimed AS (
  UPDATE rating.erasure_page p
  SET role_due = statement_timestamp() + interval '30 seconds', dispatch_turn = dispatch_turn + 1
  FROM (SELECT * FROM due UNION ALL SELECT * FROM stale WHERE NOT EXISTS(SELECT FROM due)) job
  WHERE (p.route,p.voter_id,p.page_id) = (job.route,job.voter_id,job.page_id)
  RETURNING p.route,p.voter_id,p.page_id,p.dispatch_turn
)
SELECT route,voter_id AS "voterId",page_id AS "pageId",dispatch_turn::text AS turn FROM claimed LIMIT 1;
