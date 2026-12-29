-- The sole current application or invitation for this account in this Realm.
-- A decision can be confirmed only against the manager's exact operation.
SELECT a.admission_id, a.account_id, a.admission_epoch::text AS admission_epoch, a.kind, a.state, a.message,
       a.created_at::text AS created_at, a.expires_at::text AS expires_at,
       a.created_at <= :at::timestamptz AND a.expires_at > :at::timestamptz AS live,
       a.published_at IS NOT NULL AS published,
       a.decided_at + interval '1 hour' <= :at::timestamptz AS past_enqueue_grace,
       o.operation_id, o.creation_idempotency_key AS workflow_id, o.initiator_account_id
FROM community.realm_admission a
LEFT JOIN community.realm_membership_operation o
  ON o.route = a.route AND o.operation_id = a.operation_id
 AND o.kind = 'join' AND o.realm_id = a.realm_id AND o.admission_id = a.admission_id
 AND o.member_account_id = a.account_id AND o.initiator_account_id <> a.account_id
 AND o.actor_client_id IS NOT NULL
WHERE a.route = :route::integer AND a.realm_id = :realm_id::uuid AND a.account_id = :account_id::uuid
LIMIT 1;
