-- Reverse account indexes cover the exact native roles, including sources whose
-- projection is still in flight. Each arm visits at most one page of raw keys.
-- Completed sources lose the matching role, so a restart reads the first remaining page.
WITH input AS NOT MATERIALIZED (SELECT :account_id::uuid AS id),
sources AS (
  (SELECT 'membership'::text AS kind, route, realm_id AS owner_id, realm_id AS key,
     realm_id AS related, 'epoch'::timestamptz AS due_at
   FROM community.realm_member, input WHERE account_id = input.id LIMIT 50)
  UNION ALL
  (SELECT 'membership', route, realm_id, realm_id, realm_id, 'epoch'
   FROM community.realm_member_terminal, input WHERE account_id = input.id LIMIT 50)
  UNION ALL
  (SELECT 'membership', route, realm_id, realm_id, realm_id, 'epoch'
   FROM community.realm_membership_proof, input WHERE account_id = input.id LIMIT 50)
  UNION ALL
  (SELECT 'principal', route, realm_id, generation_id, account_id, 'epoch'
   FROM community.realm_membership_proof, input WHERE principal_id = input.id LIMIT 50)
  UNION ALL
  (SELECT 'revision', route, realm_id, revision_id, realm_id, 'epoch'
   FROM community.realm_revision, input WHERE author = input.id LIMIT 50)
  UNION ALL
  (SELECT 'revision', route, realm_id, head_revision_id, realm_id, 'epoch'
   FROM community.realm, input WHERE creator = input.id LIMIT 50)
  UNION ALL
  (SELECT 'realm_remover', route, realm_id, realm_id, realm_id, removed_at
   FROM community.realm, input WHERE removed_by = input.id LIMIT 50)
  UNION ALL
  (SELECT 'admission', route, realm_id, admission_id, realm_id, created_at
   FROM community.realm_admission, input WHERE account_id = input.id LIMIT 50)
  UNION ALL
  (SELECT 'claim_request', route, realm_id, request_id, realm_id, requested_at
   FROM community.realm_claim_request, input WHERE account_id = input.id LIMIT 50)
  UNION ALL
  (SELECT 'verdict', route, publication_id, publication_id, realm_id, created_at
   FROM community.publication, input WHERE actor = input.id LIMIT 50)
  UNION ALL
  (SELECT 'ban_target', route, realm_id, account_id, realm_id, lower(valid)
   FROM community.realm_ban, input WHERE account_id = input.id LIMIT 50)
  UNION ALL
  (SELECT 'ban_actor', route, realm_id, account_id, realm_id, lower(valid) + interval '183 days'
   FROM community.realm_ban, input WHERE actor = input.id LIMIT 50)
  UNION ALL
  (SELECT 'membership_operation', route, operation_id, operation_id, realm_id, requested_at
   FROM community.realm_membership_operation, input WHERE member_account_id = input.id LIMIT 50)
  UNION ALL
  (SELECT 'membership_operation', route, operation_id, operation_id, realm_id, requested_at
   FROM community.realm_membership_operation, input WHERE initiator_account_id = input.id LIMIT 50)
  UNION ALL
  (SELECT 'membership_operation', route, operation_id, operation_id, realm_id, requested_at
   FROM community.realm_membership_operation, input WHERE original_operator_account_id = input.id LIMIT 50)
  UNION ALL
  (SELECT 'membership_operation', route, operation_id, operation_id, realm_id, requested_at
   FROM community.realm_membership_operation, input
   WHERE actor_requested_by IS NOT NULL AND split_part(actor_requested_by, ':', 4) = input.id::text LIMIT 50)
)
SELECT kind, route AS owner_route, owner_id::text AS owner_id, key::text AS key, related::text AS related,
       due_at::text AS due_at
FROM sources LIMIT 50;
