-- migrate:up
CREATE INDEX notice_recipient_thread_watch_idx ON content.notice (route, recipient_id, created_at DESC, notice_id DESC)
WHERE kind = 'thread_watch';

-- migrate:down
DROP INDEX content.notice_recipient_thread_watch_idx;
