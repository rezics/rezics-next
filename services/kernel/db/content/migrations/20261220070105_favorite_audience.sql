-- migrate:up
ALTER TABLE content.favorite ADD COLUMN audience text NOT NULL DEFAULT 'private'
  CHECK (audience IN ('public', 'private'));
CREATE INDEX favorite_record_audience_page ON content.favorite(route, account_id, audience, created_at, favorite_id);

-- migrate:down
ALTER TABLE content.favorite DROP COLUMN audience;
