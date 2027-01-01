SELECT a.account_id
FROM unnest(:routes::integer[], :ids::uuid[]) wanted(route,id)
JOIN access.account a ON a.route=wanted.route AND a.account_id=wanted.id
WHERE a.state='active' AND NOT a.authn_fenced
  AND NOT EXISTS (SELECT FROM content.erasure_fence f
                  WHERE f.route=a.route AND f.account_id=a.account_id AND f.closed_at IS NOT NULL)
ORDER BY a.route,a.account_id FOR SHARE OF a;
