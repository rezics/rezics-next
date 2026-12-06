-- migrate:up

ALTER TABLE content.thread
  ADD COLUMN question boolean DEFAULT false NOT NULL,
  ADD COLUMN published_at timestamptz,
  ADD CONSTRAINT thread_question_check
    CHECK (NOT question OR (kind = 'discussion' AND discussion_subject_id IS NOT NULL)),
  ADD CONSTRAINT thread_published_at_finite CHECK (isfinite(published_at));

UPDATE content.thread
SET published_at = created_at
WHERE visibility IN ('published', 'protected') AND first_post_id IS NOT NULL;

CREATE OR REPLACE TRIGGER thread_identity
BEFORE UPDATE ON content.thread FOR EACH ROW EXECUTE FUNCTION content.guard_identity(
  'route', 'thread_id', 'author_account_id', 'board_id', 'first_post_id', 'kind',
  'review_subject_id', 'created_at', 'discussion_subject_id', 'publication_place_id', 'question'
);

-- migrate:down
-- The publication model has one current form.
