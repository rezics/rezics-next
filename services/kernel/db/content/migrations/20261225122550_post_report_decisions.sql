-- migrate:up
-- Late Post reports need two independent seeks, one for a whole Post and one for the submitted version.
CREATE INDEX post_report_decisions ON content.moderation_decision (route, target_id, revision_id, security_revision DESC)
  WHERE target_kind = 'post';

-- migrate:down
DROP INDEX content.post_report_decisions;
