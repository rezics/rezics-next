-- migrate:up
CREATE INDEX subject_thread_publication_idx ON content.subject_thread USING btree (route, subject_id, place_id, kind, published_at DESC, thread_id DESC) WHERE (published_at IS NOT NULL);

-- migrate:down
DROP INDEX content.subject_thread_publication_idx;
