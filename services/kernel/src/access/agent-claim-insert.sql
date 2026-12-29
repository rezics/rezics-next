INSERT INTO access.agent_claim (
  route, claim_id, account_id, subject_id, relationship, origin, visibility, transaction_id
) VALUES (
  :route::integer, :claim_id::uuid, :account_id::uuid, :subject_id::uuid, :relationship::text,
  :origin::text, :visibility::text, :transaction_id::uuid
)
ON CONFLICT DO NOTHING
RETURNING claim_id::text AS id, account_id::text AS "accountId", subject_id::text AS "subjectId",
          relationship, origin, visibility, visibility_revision::text AS "visibilityRevision", created_at::text AS "createdAt";
