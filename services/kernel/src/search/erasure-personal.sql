-- Capture applicability before the first personal removal. Replays preserve the original observation.
WITH owner AS MATERIALIZED (
  SELECT a.account_id FROM access.account a JOIN access.erasure e USING(route,account_id)
  WHERE a.route=:route::integer AND a.account_id=:account_id::uuid AND a.state='deleted' AND a.authn_fenced
    AND e.version=:version::integer AND e.at=:at::text::timestamptz
  FOR SHARE OF a,e
), observed AS (
  UPDATE search.erasure_progress p SET ever_applied=p.ever_applied OR
    EXISTS(SELECT FROM search.recent_search_state WHERE partition_no=:home::integer AND route=:route::integer AND account_id=:account_id::uuid)
    OR EXISTS(SELECT FROM search.trending_member WHERE route=0 AND account_id=:account_id::uuid)
  FROM owner WHERE p.partition_no=:home::integer AND p.account_id=owner.account_id AND p.attempt=:attempt::uuid
    AND p.personal_requested AND NOT p.personal_complete AND NOT p.acked
    AND p.version=:version::integer AND p.at=:at::text::timestamptz
  RETURNING p.account_id
), removed AS (
  DELETE FROM search.recent_search_state r USING observed
    WHERE r.partition_no=:home::integer AND r.route=:route::integer AND r.account_id=observed.account_id
)
SELECT true AS acquired FROM observed LIMIT 1;
