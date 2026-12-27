-- migrate:up
-- A reply created as a draft takes its position when it first reaches readers.
-- Direct publications already have that exact timestamp in created_at.
ALTER TABLE content.post ADD COLUMN published_from_draft_at timestamptz
  CHECK (isfinite(published_from_draft_at));
CREATE INDEX discussion_reply_activity_idx ON content.post
  (route, thread_id, (COALESCE(published_from_draft_at, created_at)) DESC, post_id DESC)
  WHERE availability='available' AND visibility IN ('published','protected') AND NOT author_erased;
CREATE INDEX board_discussion_activity_idx ON content.publication_policy_thread
  (route, board_id, last_activity_at DESC, thread_id DESC) WHERE published_at IS NOT NULL;
CREATE INDEX subject_discussion_activity_idx ON content.subject_thread
  (route, subject_id, kind, question, last_activity_at DESC, thread_id DESC) WHERE published_at IS NOT NULL;
CREATE INDEX subject_place_activity_idx ON content.subject_thread
  (route, subject_id, place_id, kind, last_activity_at DESC, thread_id DESC) WHERE published_at IS NOT NULL;

-- migrate:down
DROP INDEX content.subject_place_activity_idx;
DROP INDEX content.subject_discussion_activity_idx;
DROP INDEX content.board_discussion_activity_idx;
DROP INDEX content.discussion_reply_activity_idx;
ALTER TABLE content.post DROP COLUMN published_from_draft_at;
