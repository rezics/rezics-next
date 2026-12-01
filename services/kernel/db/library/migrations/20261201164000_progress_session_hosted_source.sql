-- migrate:up
ALTER TABLE library.progress_session ADD COLUMN hosted_source jsonb;

-- migrate:down
ALTER TABLE library.progress_session DROP COLUMN hosted_source;
