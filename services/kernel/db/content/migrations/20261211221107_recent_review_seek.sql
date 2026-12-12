-- migrate:up
CREATE INDEX thread_review_discovery_recent_idx ON content.thread
  (published_at DESC, thread_id) INCLUDE (review_subject_id)
  WHERE kind = 'review' AND review_live AND availability = 'available'
    AND visibility = 'published' AND published_at IS NOT NULL;

-- migrate:down
DROP INDEX content.thread_review_discovery_recent_idx;
