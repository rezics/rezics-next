WITH retained AS (
  INSERT INTO search.public_preparation AS stored
    (partition_no, prefix, id, kind, locator, due_at, expires_at)
  VALUES (0, :prefix::text, :id::uuid, :kind::text, :locator::jsonb, :now::bigint, :expires_at::bigint)
  ON CONFLICT (partition_no, prefix, kind, (locator ->> 'key')) DO UPDATE
    SET locator = CASE
          WHEN stored.kind = 'population'
            AND EXCLUDED.kind = 'population'
            AND stored.locator ->> 'publication' IS NULL
            AND (stored.locator ->> 'meaning') IS DISTINCT FROM (EXCLUDED.locator ->> 'meaning')
          THEN EXCLUDED.locator
          ELSE stored.locator
        END,
        revision = stored.revision + CASE
          WHEN stored.kind = 'population'
            AND EXCLUDED.kind = 'population'
            AND stored.locator ->> 'publication' IS NULL
            AND (stored.locator ->> 'meaning') IS DISTINCT FROM (EXCLUDED.locator ->> 'meaning')
          THEN 1 ELSE 0
        END,
        lease_until = CASE
          WHEN stored.kind = 'population'
            AND EXCLUDED.kind = 'population'
            AND stored.locator ->> 'publication' IS NULL
            AND (stored.locator ->> 'meaning') IS DISTINCT FROM (EXCLUDED.locator ->> 'meaning')
          THEN 0
          ELSE stored.lease_until
        END,
        due_at = CASE
          WHEN stored.kind = 'population'
            AND EXCLUDED.kind = 'population'
            AND stored.locator ->> 'publication' IS NULL
            AND (stored.locator ->> 'meaning') IS DISTINCT FROM (EXCLUDED.locator ->> 'meaning')
          THEN EXCLUDED.due_at
          WHEN stored.kind='repair' AND (stored.locator ? 'bookFacet' OR stored.locator ? 'assetFacet') THEN stored.due_at
          ELSE LEAST(stored.due_at, EXCLUDED.due_at)
        END
  RETURNING id
)
SELECT id FROM retained LIMIT 1;
