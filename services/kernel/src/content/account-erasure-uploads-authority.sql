SELECT e.at::text AS at
FROM access.erasure e
JOIN access.account a USING (route,account_id)
CROSS JOIN core.partition_coverage placement
WHERE e.route=:route::integer AND e.account_id=:account_id::uuid AND e.version=1
  AND a.state='deleted' AND a.authn_fenced AND placement.singleton AND placement.ready
LIMIT 1 FOR SHARE OF a,e,placement;
