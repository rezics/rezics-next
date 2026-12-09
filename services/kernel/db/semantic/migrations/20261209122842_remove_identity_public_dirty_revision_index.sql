-- migrate:up
-- The installed capture and its exact original read use the primary key.
DROP INDEX semantic.identity_public_dirty_revision;

-- migrate:down
CREATE INDEX identity_public_dirty_revision ON semantic.identity_public_dirty (partition_no, revision, original);
