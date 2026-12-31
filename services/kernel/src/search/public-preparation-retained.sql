SELECT id FROM search.public_preparation
WHERE (partition_no,prefix,kind,locator->>'key')=(0,:prefix::text,'repair',:key::text)
  AND (locator - 'retry' - 'bookFacet' - 'assetFacet')=:locator::jsonb
  AND lease_until=0 AND due_at<=:now::bigint AND expires_at>:now::bigint
LIMIT 1;
