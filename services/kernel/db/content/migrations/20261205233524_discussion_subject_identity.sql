-- migrate:up

ALTER TABLE content.thread ADD COLUMN discussion_subject_id uuid;
ALTER TABLE content.thread ADD CONSTRAINT thread_discussion_subject_check
  CHECK (discussion_subject_id IS NULL OR kind = 'discussion');

DROP TRIGGER thread_identity ON content.thread;
CREATE TRIGGER thread_identity BEFORE UPDATE ON content.thread
FOR EACH ROW EXECUTE FUNCTION content.guard_identity(
  'route', 'thread_id', 'author_account_id', 'board_id', 'first_post_id', 'kind', 'review_subject_id', 'created_at',
  'discussion_subject_id'
);

-- migrate:down
-- The primary Subject belongs to the thread's immutable identity.
