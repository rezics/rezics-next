-- migrate:up
-- Execution identity and the grant belong to the linked command transaction.
-- Content only needs the permanent public disclosure, including after an edit.
ALTER TABLE content.thread ADD COLUMN published_by_delegate boolean DEFAULT false NOT NULL;
ALTER TABLE content.post ADD COLUMN published_by_delegate boolean DEFAULT false NOT NULL;

CREATE OR REPLACE TRIGGER thread_identity BEFORE UPDATE ON content.thread
    FOR EACH ROW EXECUTE FUNCTION content.guard_identity('route', 'thread_id', 'author_account_id', 'board_id', 'first_post_id', 'kind', 'review_subject_id', 'created_at', 'discussion_subject_id', 'publication_place_id', 'question', 'recorded_transaction_id', 'published_by_delegate');
CREATE OR REPLACE TRIGGER post_identity BEFORE UPDATE ON content.post
    FOR EACH ROW EXECUTE FUNCTION content.guard_identity('route', 'thread_id', 'post_id', 'reply_to_post_id', 'author_account_id', 'created_at', 'recorded_transaction_id', 'published_by_delegate');

-- migrate:down
CREATE OR REPLACE TRIGGER thread_identity BEFORE UPDATE ON content.thread
    FOR EACH ROW EXECUTE FUNCTION content.guard_identity('route', 'thread_id', 'author_account_id', 'board_id', 'first_post_id', 'kind', 'review_subject_id', 'created_at', 'discussion_subject_id', 'publication_place_id', 'question');
CREATE OR REPLACE TRIGGER post_identity BEFORE UPDATE ON content.post
    FOR EACH ROW EXECUTE FUNCTION content.guard_identity('route', 'thread_id', 'post_id', 'reply_to_post_id', 'author_account_id', 'created_at');

ALTER TABLE content.post DROP COLUMN published_by_delegate;
ALTER TABLE content.thread DROP COLUMN published_by_delegate;
