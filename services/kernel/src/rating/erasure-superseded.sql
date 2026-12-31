-- A historical sender can retry after Access has retired this deleted
-- subject's controller. Require its actual final source transition and all
-- target receipts, never an absent controller or a suspension alone.
SELECT true AS superseded
FROM rating.voter_state v
JOIN rating.erasure_page p USING(route,voter_id)
JOIN access.erasure e ON e.route=v.route AND e.account_id=v.voter_id
JOIN access.account a ON a.route=v.route AND a.account_id=v.voter_id
WHERE v.route=:route::integer AND v.voter_id=:voter_id::uuid
  AND e.version=1 AND a.authn_fenced AND a.state='deleted'
  AND v.state='ineligible' AND p.page_id=v.transition_id AND p.terminal
  AND p.role_generation IS NOT NULL
  AND NOT EXISTS(SELECT FROM rating.erasure_dispatch d WHERE d.route=v.route AND d.voter_id=v.voter_id)
  AND NOT EXISTS(SELECT FROM rating.erasure_page b
    WHERE b.route=v.route AND b.voter_id=v.voter_id AND NOT b.terminal)
LIMIT 1;
