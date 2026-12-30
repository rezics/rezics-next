SELECT a.account_id AS id
FROM access.account a JOIN access.erasure e USING(route,account_id)
JOIN core.history_family_coverage c ON (c.account_route,c.account_id) = (a.route,a.account_id)
WHERE a.route = :account_route::integer AND a.account_id = :account_id::uuid
  AND a.state = 'deleted' AND a.authn_fenced AND e.version = 1 AND e.at::text = :barrier_at::text
  AND c.family = 'imports' AND c.phase = 'complete' AND c.proof_id = :proof_id::uuid
  AND c.next_run = :lease::text::timestamptz
LIMIT 1 FOR SHARE OF a,e,c;
