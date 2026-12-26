-- Equal endpoints give an exact full-key seek. The owner page uses the same projection.
SELECT p.principal_id::text AS "accountId", p.request_id::text AS "grantId",
       p.assigned_actor_id::text AS "recipientId", p.publishing_role AS role,
       p.publishing_place_id::text AS "placeId", p.publishing_thread_id::text AS "threadId",
       p.publishing_actions AS actions, p.recipient_version::text AS "recipientVersion",
       lower(p.issued_valid)::text AS "createdAt", upper(p.issued_valid)::text AS "expiresAt",
       a.operator_account_id IS NOT NULL AS automated,
       CASE WHEN p.revoked_at IS NOT NULL OR a.operator_relation_version <> p.principal_version THEN 'revoked'
            WHEN NOT p.valid @> :at::timestamptz THEN 'expired'
            WHEN p.pairing_digest IS NULL OR p.claimed_at IS NOT NULL THEN 'active'
            WHEN lower(p.issued_valid) + interval '15 minutes' > :at::timestamptz THEN 'pending'
            ELSE 'expired' END AS status
FROM access.principal_assignment p
JOIN access.account a ON a.route = p.route AND a.account_id = p.principal_id
WHERE p.route = :route::integer AND p.principal_id = :account_id::uuid
  AND p.publishing_place_id IS NOT NULL AND p.creator_principal_id = p.principal_id
  AND a.kind = 'actor' AND a.state = 'active' AND NOT a.authn_fenced
  AND p.request_id BETWEEN :first::uuid AND :last::uuid AND p.request_id < :before::uuid
ORDER BY p.request_id DESC
LIMIT :take::integer;
