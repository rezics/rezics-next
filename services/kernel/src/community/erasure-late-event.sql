-- The unique event locator names one source. A membership operation can
-- identify up to four separate accounts. Never accept a different barrier.
SELECT l.account_id::text AS account_id, l.route,
  EXISTS (SELECT FROM access.erasure e
          JOIN access.account a USING (route, account_id)
          JOIN community.erasure_fence f USING (route, account_id)
          WHERE e.route = l.route AND e.account_id = l.account_id AND e.version = 1
            AND a.state = 'deleted' AND a.authn_fenced AND f.closed_at IS NOT NULL
            AND e.at <= f.closed_at
            AND NOT EXISTS (SELECT FROM community.account_erasure_progress p
                            WHERE p.route = e.route AND p.account_id = e.account_id AND p.erased_at <> e.at)) AS valid
FROM access.erasure_late_item l
WHERE l.participant = 'community' AND l.locator = :locator::text AND l.resolved_at IS NULL
ORDER BY l.route, l.account_id LIMIT 5;
