UPDATE access.principal_assignment p
SET revoked_at = :at::timestamptz, valid = p.valid * tstzrange(NULL, :at::timestamptz, '[)')
FROM access.account a
WHERE p.route = :route::integer AND p.principal_id = :account_id::uuid AND p.request_id = :grant_id::uuid
  AND p.publishing_place_id IS NOT NULL AND p.revoked_at IS NULL
  AND a.route = p.route AND a.account_id = p.principal_id AND a.kind = 'actor'
  AND a.state = 'active' AND NOT a.authn_fenced AND a.minimum_authn_epoch <= :authn_epoch
RETURNING p.request_id;
