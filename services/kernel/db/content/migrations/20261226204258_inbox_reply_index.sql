-- migrate:up
CREATE INDEX notice_recipient_reply_idx ON content.notice (route, recipient_id, created_at DESC, notice_id DESC)
WHERE kind = 'reply';

-- migrate:down
DROP INDEX content.notice_recipient_reply_idx;
