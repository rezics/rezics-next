UPDATE access.principal_assignment p
SET claimed_at = :at::timestamptz
FROM access.account a
WHERE p.route = :route::integer AND p.principal_id = :account_id::uuid AND p.request_id = :grant_id::uuid
  AND p.publishing_place_id IS NOT NULL AND p.publishing_role IS NULL
  AND p.assigned_actor_id = :recipient_id::uuid AND p.recipient_version = :recipient_version::text::bigint
  AND p.claimed_at IS NULL AND p.pairing_digest = decode(:pairing::text, 'hex')
  AND p.revoked_at IS NULL AND p.valid @> :at::timestamptz
  AND lower(p.issued_valid) + interval '15 minutes' > :at::timestamptz
  AND a.route = p.route AND a.account_id = p.principal_id AND a.kind = 'actor'
  AND a.state = 'active' AND NOT a.authn_fenced AND a.operator_relation_version = p.principal_version
RETURNING p.request_id;
