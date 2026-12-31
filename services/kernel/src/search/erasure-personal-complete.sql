-- Only the terminal account and both native personal stores can settle this part.
UPDATE search.erasure_progress p SET personal_complete=true
FROM access.account a JOIN access.erasure e USING(route,account_id)
WHERE p.partition_no=:home::integer AND p.account_id=:account_id::uuid AND p.attempt=:attempt::uuid
  AND p.personal_requested AND NOT p.acked AND p.version=:version::integer AND p.at=:at::text::timestamptz
  AND a.route=:route::integer AND a.account_id=p.account_id AND a.state='deleted' AND a.authn_fenced
  AND e.version=p.version AND e.at=p.at
  AND NOT EXISTS (SELECT FROM search.recent_search_state WHERE partition_no=:home::integer AND route=:route::integer AND account_id=p.account_id)
  AND EXISTS (SELECT FROM search.trending_blocked WHERE route=0 AND kind='account' AND identity=p.account_id)
  AND NOT EXISTS (SELECT FROM search.trending_member WHERE route=0 AND account_id=p.account_id);
