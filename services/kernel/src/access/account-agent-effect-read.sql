WITH input AS (SELECT :route::integer AS route)
SELECT account.account_id::text AS "accountId", account.state,
       account.authn_fenced AS fenced, account.agent_verified AS "agentVerified",
       account.pending_agent_receipt_id::text AS "pendingAgentReceiptId",
       account.discovery_revision::text AS revision,
       account.main_source_position::text AS "mainPosition",
       CASE WHEN account.state <> 'active' OR account.authn_fenced THEN EXISTS (
         SELECT FROM semantic.subject
         WHERE route = input.route AND subject_id = :agent_id::uuid
       ) ELSE false END AS "hasAgent"
FROM input
JOIN access.account account ON account.route = input.route
WHERE account.account_id = :account_id::uuid;
