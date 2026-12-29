-- A project can use the same root for up to 64 components. Seek unique keys before fetching drafts.
WITH consumers AS MATERIALIZED (
  SELECT DISTINCT ON (resource_id) resource_id
  FROM library.resource_target
  WHERE route = :route::integer AND account_id = :account_id::uuid
    AND repository_id = :repository_id::uuid AND resource_id > :after::uuid
  ORDER BY resource_id
  LIMIT :take::integer
)
SELECT c.resource_id AS id, r.revision::text AS revision, r.draft
FROM consumers c
CROSS JOIN LATERAL (
  SELECT revision, draft FROM library.resource
  WHERE route = :route::integer AND account_id = :account_id::uuid AND resource_id = c.resource_id
  LIMIT 1
) r
ORDER BY c.resource_id;
