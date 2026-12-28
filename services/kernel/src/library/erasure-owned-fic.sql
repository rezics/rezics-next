-- Three parents and at most 96 cascade-deleted return references.
WITH keys AS MATERIALIZED (
  SELECT id FROM library.fic
  WHERE route=:route AND account_id=:account_id
  ORDER BY id LIMIT 3
)
DELETE FROM library.fic item USING keys
WHERE item.route=:route AND item.account_id=:account_id AND item.id=keys.id
RETURNING true AS removed;
