SELECT resource_id AS id, revision::text AS revision, draft
FROM library.resource
WHERE route = :route::integer AND account_id = :account_id::uuid AND resource_id = :id::uuid
LIMIT 1;
