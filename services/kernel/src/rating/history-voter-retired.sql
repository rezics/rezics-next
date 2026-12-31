-- A stray erasure row without the native deletion is not a reason to drop work.
SELECT EXISTS (
  SELECT FROM access.account a
  WHERE (a.route,a.account_id)=(e.route,e.account_id)
    AND e.version=1 AND a.state='deleted' AND a.authn_fenced
  FOR SHARE OF a
) AS confirmed
FROM access.erasure e
WHERE e.route=:route::integer AND e.account_id=:account_id::uuid
LIMIT 1 FOR SHARE OF e;
