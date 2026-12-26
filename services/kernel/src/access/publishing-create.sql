INSERT INTO access.principal_assignment
  (route, principal_id, creator_principal_id, request_id, assigned_actor_id, valid, transaction_id,
   publishing_place_id, publishing_thread_id, publishing_actions, publishing_role,
   principal_version, recipient_version, pairing_digest)
SELECT a.route, a.account_id, a.account_id, :grant_id::uuid, :recipient_id::uuid,
       tstzrange(:at::timestamptz, :expires_at::timestamptz, '[)'), :transaction_id::uuid,
       :place_id::uuid, :thread_id::nullable(uuid), :actions::text[], :role::nullable(text),
       a.operator_relation_version, :recipient_version::text::bigint, decode(:pairing::nullable(text), 'hex')
FROM access.account a
WHERE a.route = :route::integer AND a.account_id = :account_id::uuid AND a.kind = 'actor'
  AND a.state = 'active' AND NOT a.authn_fenced AND a.minimum_authn_epoch <= :authn_epoch
RETURNING request_id;
