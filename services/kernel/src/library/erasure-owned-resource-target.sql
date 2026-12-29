WITH keys AS MATERIALIZED (
  SELECT resource_id, target_id FROM library.resource_target
  WHERE route = :route::integer AND account_id = :account_id::uuid
  ORDER BY resource_id, target_id LIMIT 100
)
DELETE FROM library.resource_target AS t USING keys
WHERE t.route = :route::integer AND t.account_id = :account_id::uuid
  AND t.resource_id = keys.resource_id AND t.target_id = keys.target_id
RETURNING true AS removed;
