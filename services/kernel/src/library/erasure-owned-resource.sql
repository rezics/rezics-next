WITH keys AS MATERIALIZED (
  SELECT resource_id FROM library.resource
  WHERE route = :route::integer AND account_id = :account_id::uuid
  ORDER BY resource_id LIMIT 100
)
DELETE FROM library.resource AS r USING keys
WHERE r.route = :route::integer AND r.account_id = :account_id::uuid AND r.resource_id = keys.resource_id
RETURNING true AS removed;
