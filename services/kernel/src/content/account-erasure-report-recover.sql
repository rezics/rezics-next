SELECT r.route AS report_route,r.report_id::text AS report_id
FROM content.report r
WHERE r.reporter_account_id=:account_id::uuid
  AND EXISTS(SELECT FROM content.account_erasure_progress p
    JOIN access.erasure e USING(route,account_id)
    WHERE p.route=:route::integer AND p.account_id=:account_id::uuid
      AND p.phase='reactions' AND p.erased_at=e.at AND e.version=1)
ORDER BY r.route,r.report_id LIMIT 50;
