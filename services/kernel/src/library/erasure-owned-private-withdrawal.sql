WITH keys AS MATERIALIZED (
  SELECT deletion_id FROM library.private_withdrawal
  WHERE route = :route::integer AND account_id = :account_id::uuid
  ORDER BY deletion_id LIMIT 100
)
DELETE FROM library.private_withdrawal AS item USING keys
WHERE item.route = :route::integer AND item.account_id = :account_id::uuid
  AND item.deletion_id = keys.deletion_id
RETURNING true AS removed;
