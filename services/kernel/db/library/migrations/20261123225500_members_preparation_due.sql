-- migrate:up
CREATE INDEX members_preparation_due ON library.members_preparation
  (state, last_read_at, route, owner_account_id, collection_id, episode_id);

-- migrate:down
DROP INDEX library.members_preparation_due;
