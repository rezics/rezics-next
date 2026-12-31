-- migrate:up
-- Old rows have no acknowledged page. Only the owner may advance a purge
-- after the last revision and its object cleanup have both succeeded.
ALTER TABLE content.post
  ADD COLUMN purge_after_at timestamptz,
  ADD COLUMN purge_after_revision_id uuid;

-- migrate:down
ALTER TABLE content.post
  DROP COLUMN purge_after_at,
  DROP COLUMN purge_after_revision_id;
