WITH input AS NOT MATERIALIZED (
  SELECT :include_private::boolean AS include_private,
         :owner_account_id::nullable(uuid) AS owner_account_id
)
SELECT r.route, r.report_id, target_kind, target_id, revision_id,
       CASE WHEN input.include_private THEN reason END AS reason,
       CASE WHEN input.include_private THEN rule_post_id END AS rule_post_id,
       CASE WHEN input.include_private THEN rule_revision_id END AS rule_revision_id,
       CASE WHEN input.include_private THEN rule_block_id END AS rule_block_id,
       CASE WHEN input.include_private THEN evidence END AS evidence,
       reporter_account_id,
       outcome,
       to_char(resolved_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS resolved_at,
       recorded_transaction_id, triage.revision AS triage_revision, triage.assignee_id, triage.offered_to, triage.urgent,
       to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at
FROM content.report r CROSS JOIN input
LEFT JOIN LATERAL (
  SELECT revision, assignee_id, offered_to, urgent
  FROM content.report_triage c
  WHERE input.include_private AND input.owner_account_id IS NULL
    AND c.route = r.route AND c.report_id = r.report_id
  ORDER BY revision DESC LIMIT 1
) triage ON true
WHERE route = :route::integer AND report_id = :report_id::uuid
  AND (input.owner_account_id IS NULL OR reporter_account_id = input.owner_account_id);
