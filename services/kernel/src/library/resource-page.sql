SELECT resource_id AS id, revision::text AS revision, draft, draft ->> 'kind' AS kind
FROM library.resource
WHERE route = :route::integer AND account_id = :account_id::uuid
  AND resource_id > :after::uuid AND draft IS NOT NULL;
