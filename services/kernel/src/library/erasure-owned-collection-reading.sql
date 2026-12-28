WITH keys AS MATERIALIZED (
  SELECT collection_id, member_id FROM library.collection_reading_choice
  WHERE route=:route AND account_id=:account_id
  ORDER BY collection_id, member_id LIMIT 100
)
DELETE FROM library.collection_reading_choice c USING keys
WHERE c.route=:route AND c.account_id=:account_id
  AND c.collection_id=keys.collection_id AND c.member_id=keys.member_id
RETURNING true AS removed;
