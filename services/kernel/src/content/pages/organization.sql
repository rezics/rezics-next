SELECT m.organization_id
FROM access.organization_member m
JOIN access.account a ON a.route=m.route AND a.account_id=m.organization_id
WHERE m.route=:route::integer AND m.organization_id=:organization::uuid
  AND m.member_account_id=:actor::uuid AND m.valid @> :at::text::timestamptz
  AND upper_inf(m.valid) AND a.kind='organization' AND a.state='active' AND NOT a.authn_fenced
  AND (NOT :owner::boolean OR m.role='owner')
LIMIT 1 FOR SHARE OF m, a;
