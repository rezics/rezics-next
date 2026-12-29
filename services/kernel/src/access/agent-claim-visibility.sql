UPDATE access.agent_claim
SET visibility = :visibility::text, visibility_revision = visibility_revision + 1, transaction_id = :transaction_id::uuid
WHERE route = :route::integer AND account_id = :account_id::uuid AND claim_id = :claim_id::uuid
  AND ended_at IS NULL AND visibility <> :visibility::text
  AND visibility_revision::text = :expected_revision::text
RETURNING claim_id::text AS id;
