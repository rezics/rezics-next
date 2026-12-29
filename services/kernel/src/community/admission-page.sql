-- Seek the raw window before inspecting invitation operations. Missing,
-- ineligible or erased parties can reduce a page without causing a refill.
WITH candidates AS MATERIALIZED (
  SELECT route, realm_id, admission_id, account_id, kind, message, created_at, expires_at, operation_id
  FROM community.realm_admission
  WHERE route = :route::integer AND realm_id = :realm_id::uuid AND admission_epoch = :epoch::text::bigint
    AND state = 'pending' AND expires_at > :at::timestamptz
    AND (expires_at, admission_id) > (:after_at::timestamptz, :after_id::uuid)
  ORDER BY expires_at, admission_id
  LIMIT 21
)
SELECT a.admission_id, a.account_id, a.kind, a.message, a.created_at <= :at::timestamptz AS started,
       a.created_at::text AS created_at, a.expires_at::text AS expires_at, o.initiator_account_id AS issuer
FROM candidates a
LEFT JOIN LATERAL (
  SELECT initiator_account_id
  FROM community.realm_membership_operation
  WHERE route = a.route AND operation_id = a.operation_id AND realm_id = a.realm_id
    AND admission_id = a.admission_id AND member_account_id = a.account_id
    AND initiator_account_id <> a.account_id AND actor_client_id IS NOT NULL AND kind = 'join'
  LIMIT 1
) o ON true
ORDER BY a.expires_at, a.admission_id;
