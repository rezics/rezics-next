-- migrate:up
CREATE INDEX copy_live_location_created
    ON library.copy (route, account_id, location, created_at, copy_id)
    WHERE deletion_id IS NULL;

CREATE INDEX copy_live_platform_created
    ON library.copy (route, account_id, platform_id, created_at, copy_id)
    WHERE deletion_id IS NULL AND platform_id IS NOT NULL;

-- migrate:down
DROP INDEX library.copy_live_platform_created;
DROP INDEX library.copy_live_location_created;
