-- migrate:up transaction:false
CREATE INDEX CONCURRENTLY notice_recipient_moderation_idx
  ON content.notice (route, recipient_id, created_at DESC, notice_id DESC)
  WHERE kind = 'moderation_decision';

-- migrate:down transaction:false
DROP INDEX CONCURRENTLY content.notice_recipient_moderation_idx;
