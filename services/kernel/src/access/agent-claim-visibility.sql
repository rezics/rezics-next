UPDATE access.agent_claim
SET visibility = :visibility::text, transaction_id = :transaction_id::uuid
WHERE route = :route::integer AND account_id = :account_id::uuid AND claim_id = :claim_id::uuid
  AND ended_at IS NULL AND visibility = :expected_visibility::text
RETURNING claim_id::text AS id;
