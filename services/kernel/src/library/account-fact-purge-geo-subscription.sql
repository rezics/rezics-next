WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :account_id::uuid AS account_id,
         :after_id::nullable(uuid) AS after_id, :limit::integer AS page_limit
), source AS MATERIALIZED (
  SELECT subscription_id
  FROM library.geo_subscription AS fact CROSS JOIN input
  WHERE fact.route = input.route AND fact.account_id = input.account_id
    AND (input.after_id IS NULL OR fact.subscription_id > input.after_id)
  ORDER BY subscription_id
  LIMIT (SELECT page_limit FROM input)
), removed AS (
  DELETE FROM library.geo_subscription AS fact USING source, input
  WHERE fact.route = input.route AND fact.account_id = input.account_id
    AND fact.subscription_id = source.subscription_id
  RETURNING fact.subscription_id
)
SELECT source.subscription_id AS id, removed.subscription_id IS NOT NULL AS removed
FROM source LEFT JOIN removed USING (subscription_id)
ORDER BY source.subscription_id;
