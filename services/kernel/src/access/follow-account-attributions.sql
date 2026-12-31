SELECT account.account_id AS id, account.kind, account.handle, account.display_name AS "displayName",
       account.agent_verified AS verified, account.agent_subject_id AS "subjectId",
       account.agent_verification_receipt_id AS "receiptId"
FROM unnest(:account_ids::uuid[]) AS requested(account_id)
JOIN LATERAL (
  SELECT account_id, kind, handle, display_name, agent_verified, agent_subject_id, agent_verification_receipt_id
  FROM access.account
  WHERE route = :route::integer AND account_id = requested.account_id
    AND state = 'active' AND NOT authn_fenced
    AND (NOT agent_verified OR (NOT main_automated AND (main_source_position IS NOT NULL OR operator_account_id IS NULL)))
    AND coalesce(length(display_name), 0) <= 4096
  LIMIT 1
) account ON true;
