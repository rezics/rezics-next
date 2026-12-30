SELECT e.version, e.at::text AS at FROM access.erasure e
JOIN access.account a USING(route, account_id)
WHERE e.route = :route::integer AND e.account_id = :account_id::uuid
  AND a.state = 'deleted' AND a.authn_fenced;
