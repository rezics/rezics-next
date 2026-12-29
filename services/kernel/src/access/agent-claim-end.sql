UPDATE access.agent_claim
SET end_kind = :kind::text, end_reason = :reason::nullable(text), ended_at = statement_timestamp(),
    visibility = 'private', transaction_id = :transaction_id::uuid
WHERE route = :route::integer AND account_id = :account_id::uuid AND claim_id = :claim_id::uuid
  AND ended_at IS NULL
RETURNING claim_id::text AS id;
