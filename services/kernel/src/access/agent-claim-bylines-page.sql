SELECT claim_id::text AS id, account_id::text AS "accountId", subject_id::text AS "subjectId",
       relationship, origin, visibility, visibility_revision::text AS "visibilityRevision", created_at::text AS "createdAt"
FROM access.agent_claim
WHERE route = :route::integer AND account_id = :account_id::uuid
  AND ended_at IS NULL AND relationship = 'pen_name'
  AND claim_id < :after_id::uuid
ORDER BY claim_id DESC
LIMIT :limit::integer;
