-- The service owns one retained original. Replaying a legacy event cannot
-- release it and replacing the lease invalidates a stale worker's result.
WITH retired AS (
  DELETE FROM rating.erasure_page p USING rating.erasure_dispatch d
  WHERE d.route=:route::integer AND d.voter_id=:voter_id::uuid AND d.phase='paging'
    AND d.dispatch_id=:dispatch_id::uuid AND d.turn=:turn::text::bigint
    AND (p.route,p.voter_id,p.page_id)=(d.route,d.voter_id,(d.delivery->>'erasurePageId')::uuid)
    AND p.page_id=:page_id::uuid AND NOT p.terminal
  RETURNING true AS complete
)
SELECT complete FROM retired LIMIT 1;
