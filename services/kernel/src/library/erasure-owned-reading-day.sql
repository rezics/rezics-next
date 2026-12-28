WITH keys AS MATERIALIZED (
  SELECT day FROM library.reading_day
  WHERE route = :route::integer AND account_id = :account_id::uuid
  ORDER BY day LIMIT 100
)
DELETE FROM library.reading_day AS item USING keys
WHERE item.route = :route::integer AND item.account_id = :account_id::uuid
  AND item.day = keys.day
RETURNING true AS removed;
