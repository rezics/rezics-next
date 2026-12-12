-- migrate:up

ALTER TABLE content.thread
  ADD COLUMN reply_lock_version uuid,
  ADD COLUMN reply_lock_reason text,
  ADD CONSTRAINT thread_reply_lock_check CHECK (
    (reply_lock_version IS NULL AND reply_lock_reason IS NULL)
    OR (kind = 'discussion' AND reply_lock_version IS NOT NULL
      AND (reply_lock_reason IS NULL OR reply_lock_reason IN ('off_topic', 'safety', 'concluded')))
  ),
  ADD COLUMN answer_selection_id uuid,
  ADD COLUMN accepted_answer_post_id uuid,
  ADD COLUMN accepted_answer_revision_id uuid,
  ADD CONSTRAINT thread_accepted_answer_check CHECK (
    (accepted_answer_post_id IS NULL AND accepted_answer_revision_id IS NULL)
    OR (answer_selection_id IS NOT NULL AND kind = 'discussion'
      AND accepted_answer_post_id IS NOT NULL AND accepted_answer_revision_id IS NOT NULL
      AND first_post_id IS NOT NULL AND accepted_answer_post_id <> first_post_id)
  ),
  ADD CONSTRAINT thread_accepted_answer_revision_fk
    FOREIGN KEY (route, thread_id, accepted_answer_post_id, accepted_answer_revision_id)
    REFERENCES content.revision(route, thread_id, post_id, revision_id);

-- migrate:down
-- Forward only. Retain the selection version across withdrawal.
