WITH input AS NOT MATERIALIZED (SELECT :account_id::uuid AS account_id)
UPDATE community.realm_membership_operation
SET member_account_id = CASE WHEN member_account_id = i.account_id THEN NULL ELSE member_account_id END,
    initiator_account_id = CASE WHEN initiator_account_id = i.account_id THEN NULL ELSE initiator_account_id END,
    original_operator_account_id = CASE WHEN original_operator_account_id = i.account_id THEN NULL ELSE original_operator_account_id END,
    actor_client_id = NULL, actor_scopes = NULL, actor_requested_by = NULL, actor_authn_epoch = NULL,
    original_minimum_authn_epoch = NULL, original_delegation_transaction_id = NULL, original_delegation_issued_valid = NULL
FROM input i
WHERE route = :owner_route::integer AND operation_id = :owner_id::uuid
  AND requested_at = :due_at::timestamptz
  AND (member_account_id = i.account_id OR initiator_account_id = i.account_id
    OR original_operator_account_id = i.account_id OR split_part(actor_requested_by, ':', 4) = i.account_id::text)
RETURNING operation_id;
