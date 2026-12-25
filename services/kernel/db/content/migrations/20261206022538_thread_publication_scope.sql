-- migrate:up

DROP TRIGGER thread_identity ON content.thread;
ALTER TABLE content.thread DROP COLUMN publication_audience_id;
CREATE TRIGGER thread_identity BEFORE UPDATE ON content.thread
FOR EACH ROW EXECUTE FUNCTION content.guard_identity(
  'route', 'thread_id', 'author_account_id', 'board_id', 'first_post_id', 'kind', 'review_subject_id', 'created_at',
  'discussion_subject_id', 'publication_place_id'
);

DROP INDEX content.thread_one_live_review_idx;
CREATE UNIQUE INDEX thread_one_live_review_idx
  ON content.thread (route, publication_place_id, author_account_id, review_subject_id)
  WHERE kind = 'review' AND review_live AND availability = 'available' AND visibility <> 'taken_down';

-- Across places, seek directly to one author's live reviews of a work.
CREATE INDEX thread_author_work_reviews_idx
  ON content.thread (route, author_account_id, review_subject_id, created_at DESC, thread_id DESC)
  WHERE kind = 'review' AND review_live AND availability = 'available' AND visibility <> 'taken_down';

-- migrate:down
-- Reviews and their publication place have one current data contract.
