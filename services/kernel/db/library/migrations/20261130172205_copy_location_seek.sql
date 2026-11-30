-- migrate:up
CREATE INDEX copy_live_location_created
    ON library.copy (route, account_id, location, created_at, copy_id)
    WHERE deletion_id IS NULL;

-- migrate:down
DROP INDEX library.copy_live_location_created;
