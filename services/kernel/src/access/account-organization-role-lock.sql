-- Only the current tenure can authorize a command, even if its time predates a revocation.
-- Native leave closes or deletes this row and rejoining creates a new row key.
SELECT m.role, m.row_key::text AS "membershipKey"
FROM access.organization_member m
JOIN access.account a ON a.route = m.route AND a.account_id = m.organization_id
WHERE m.route = :route::integer AND m.organization_id = :organization_id::uuid
  AND m.member_account_id = :member_id::uuid AND m.role = :role::text AND m.valid @> :at::timestamptz
  AND upper_inf(m.valid) AND a.kind = 'organization' AND a.state = 'active' AND NOT a.authn_fenced
LIMIT 1 FOR SHARE OF m, a;
