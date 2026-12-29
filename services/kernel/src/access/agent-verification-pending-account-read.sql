SELECT request_id::text AS id, account_id::text AS "accountId", account_kind AS "accountKind",
       requested_by::text AS "requestedBy", catalogue_subject_id::text AS "catalogueSubjectId", relationship, visibility,
       statement, links, state, reason, problem_type AS "problemType", problem_detail AS "problemDetail",
       decision_receipt_id::text AS "decisionReceiptId", decided_by::text AS "decidedBy",
       created_at::text AS "createdAt", updated_at::text AS "updatedAt"
FROM access.agent_verification_request
WHERE route = 0 AND account_id = :account_id::uuid AND state IN ('pending', 'approving')
ORDER BY created_at DESC, request_id DESC
LIMIT 1;
