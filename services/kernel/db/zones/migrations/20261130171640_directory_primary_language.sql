-- migrate:up
CREATE INDEX zone_directory_language_keys ON zones.zone ((configuration ->> 'primaryLanguage'), zone_id)
WHERE state = 'active' AND visibility = 'public' AND configuration IS NOT NULL AND mounts IS NOT NULL
  AND withholding -> '' IS NULL AND withholding -> '/primaryLanguage' IS NULL;

-- migrate:down
DROP INDEX zones.zone_directory_language_keys;
