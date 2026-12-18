-- migrate:up
ALTER TABLE library.follow ADD COLUMN target_account_kind text,
  ADD CONSTRAINT follow_target_account_kind_check
    CHECK (target_account_kind IS NULL OR
           (target_type = 'subject' AND target_account_kind IN ('actor', 'organization')));

-- Populate the private selector from the current native agent binding. This metadata-only
-- change under the ALTER lock must not advance count revisions or enqueue replacement work.
ALTER TABLE library.follow DISABLE TRIGGER follow_count_source_change;
UPDATE library.follow AS edge
SET target_account_kind = account.kind
FROM semantic.account_agent_subject AS link
JOIN access.account AS account
  ON (account.route, account.account_id) = (link.account_route, link.account_id)
LEFT JOIN access.agent_page AS page
  ON (page.route, page.subject_id) = (link.route, link.subject_id)
CROSS JOIN LATERAL (SELECT link.subject_id UNION SELECT link.agent_id) AS candidate(id)
WHERE edge.target_type = 'subject' AND edge.state = 'following' AND edge.target_id = candidate.id
  AND account.state NOT IN ('pending', 'deleted')
  AND account.agent_verified = link.verified
  AND ((NOT link.verified AND link.subject_id = link.agent_id)
       OR (link.verified AND account.agent_subject_id = link.subject_id AND page.account_id = account.account_id
           AND page.verification_receipt_id = account.agent_verification_receipt_id
           AND account.agent_verification_receipt_id::text = link.receipt_id));
ALTER TABLE library.follow ENABLE TRIGGER follow_count_source_change;

CREATE INDEX follow_account_agent_page
  ON library.follow (route, account_id, target_account_kind, updated_at DESC, target_id)
  WHERE state = 'following' AND target_account_kind IS NOT NULL;

-- migrate:down
DROP INDEX library.follow_account_agent_page;
ALTER TABLE library.follow DROP COLUMN target_account_kind;
