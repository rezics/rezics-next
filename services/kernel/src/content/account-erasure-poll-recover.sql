-- The caller holds the placement lock. Seek only the account partition's
-- routes unless the global owner index is authoritative. An absent witness
-- must be distinguishable from an authorized empty range.
SELECT ARRAY(
  SELECT b.thread_id FROM content.community_poll_ballot b
  WHERE b.account_id=p.account_id AND b.route>=:first_route::integer AND b.route<:end_route::integer
  ORDER BY b.route,b.thread_id LIMIT :limit::integer
) AS ids
FROM content.account_erasure_progress p
JOIN access.erasure e USING(route,account_id)
JOIN access.account a USING(route,account_id)
WHERE p.route=:route::integer AND p.account_id=:account_id::uuid
  AND p.phase='poll-ballots' AND p.erased_at=e.at AND e.version=1
  AND a.state='deleted' AND a.authn_fenced
LIMIT 1;
