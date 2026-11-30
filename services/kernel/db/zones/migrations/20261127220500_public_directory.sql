-- migrate:up
CREATE INDEX zone_directory_keys ON zones.zone (zone_id)
WHERE state = 'active' AND visibility = 'public' AND configuration IS NOT NULL AND mounts IS NOT NULL;

-- migrate:down
DROP INDEX zones.zone_directory_keys;
