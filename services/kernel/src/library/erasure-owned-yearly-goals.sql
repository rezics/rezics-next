WITH keys AS MATERIALIZED (
  SELECT year, metric FROM library.yearly_completion_goal
  WHERE route = :route::integer AND account_id = :account_id::uuid
  ORDER BY year, metric LIMIT 100
)
DELETE FROM library.yearly_completion_goal AS goal USING keys
WHERE goal.route = :route::integer AND goal.account_id = :account_id::uuid
  AND goal.year = keys.year AND goal.metric = keys.metric
RETURNING true AS removed;
