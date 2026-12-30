SELECT a.kind, a.state, a.authn_fenced AS fenced
FROM access.principal_assignment p
JOIN access.account a ON a.route = p.route AND a.account_id = p.principal_id
WHERE p.route = :route AND p.principal_id = :principal_id AND p.request_id = :request_id
  AND p.creator_principal_id = p.principal_id AND p.assigned_actor_id = :actor_id
  AND p.publishing_place_id IS NULL AND p.revoked_at IS NULL AND p.valid @> clock_timestamp()
  AND a.operator_account_id IS NULL
LIMIT 1 FOR SHARE OF p, a NOWAIT;
