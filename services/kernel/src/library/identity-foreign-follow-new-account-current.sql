-- Lock the same account owner as ordinary follow replacement. Missing native source is unavailable.
WITH requested AS MATERIALIZED (
  SELECT $1::integer account_route,$2::uuid account_id,$3::uuid original
)
SELECT s.revision::text,s.desired_eligible AS eligible,
       s.source_following=COALESCE(f.target_type='subject' AND f.state='following',false)
       AND s.desired_eligible=(a.state='active' AND NOT a.authn_fenced
         AND COALESCE(f.target_type='subject' AND f.state='following',false)) AS current
FROM requested i
JOIN access.account a ON (a.route,a.account_id)=(i.account_route,i.account_id)
JOIN library.follow_count_owner o ON (o.route,o.account_id)=(a.route,a.account_id)
JOIN library.follow_count_source s ON (s.route,s.account_id,s.target_type,s.target_id)=(o.route,o.account_id,'subject',i.original)
LEFT JOIN library.follow f ON (f.route,f.account_id,f.target_id)=(a.route,a.account_id,i.original)
WHERE NOT (a.state='deleted' AND a.authn_fenced)
FOR SHARE OF a FOR UPDATE OF o,s;
