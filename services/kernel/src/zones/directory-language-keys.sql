SELECT route, zone_id AS id
FROM zones.zone
WHERE state = 'active' AND visibility = 'public' AND configuration IS NOT NULL AND mounts IS NOT NULL
  AND withholding -> '' IS NULL AND withholding -> '/primaryLanguage' IS NULL
  AND configuration ->> 'primaryLanguage' = :primaryLanguage::text
  AND zone_id > :after::uuid
ORDER BY zone_id LIMIT :limit::integer;
