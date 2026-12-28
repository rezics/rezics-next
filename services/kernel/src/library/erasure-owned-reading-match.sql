WITH keys AS MATERIALIZED (
  SELECT subject_id FROM library.reading_match
  WHERE route = :route::integer AND account_id = :account_id::uuid
  ORDER BY subject_id LIMIT 100
)
DELETE FROM library.reading_match item USING keys
WHERE item.route = :route::integer AND item.account_id = :account_id::uuid AND item.subject_id = keys.subject_id
RETURNING true AS removed;
