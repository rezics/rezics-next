-- migrate:up
ALTER TABLE content.subject_thread ADD COLUMN published_at timestamptz,
  ADD COLUMN question boolean DEFAULT false NOT NULL,
  ADD CONSTRAINT subject_thread_publication_finite CHECK (isfinite(published_at));

ALTER TABLE content.subject_thread DISABLE TRIGGER subject_thread_identity;

UPDATE content.subject_thread AS candidate
SET published_at = thread.published_at, question = thread.question
FROM content.thread
WHERE thread.route = candidate.thread_route AND thread.thread_id = candidate.thread_id
  AND (thread.published_at IS NOT NULL OR thread.question);

ALTER TABLE content.subject_thread ENABLE TRIGGER subject_thread_identity;

CREATE INDEX subject_community_feed_idx ON content.subject_thread
  (route, subject_id, kind, question, published_at DESC, thread_id DESC)
  WHERE published_at IS NOT NULL;

ALTER TABLE content.publication_policy_thread ADD COLUMN published_at timestamptz,
  ADD COLUMN question boolean DEFAULT false NOT NULL,
  ADD CONSTRAINT publication_policy_thread_publication_finite CHECK (isfinite(published_at));

UPDATE content.publication_policy_thread AS candidate
SET published_at = thread.published_at, question = thread.question
FROM content.thread
WHERE thread.route = get_byte(uuid_send(candidate.thread_id), 10) * 256 + get_byte(uuid_send(candidate.thread_id), 11)
  AND thread.thread_id = candidate.thread_id AND (thread.published_at IS NOT NULL OR thread.question);

CREATE INDEX publication_policy_community_feed_idx ON content.publication_policy_thread
  (route, board_id, published_at DESC, thread_id DESC)
  WHERE published_at IS NOT NULL AND NOT question;

-- migrate:down
DROP INDEX content.publication_policy_community_feed_idx;
ALTER TABLE content.publication_policy_thread DROP COLUMN published_at, DROP COLUMN question;
DROP INDEX content.subject_community_feed_idx;
ALTER TABLE content.subject_thread DROP COLUMN published_at, DROP COLUMN question;
