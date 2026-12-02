WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route,
         :buyer_account_id::uuid AS buyer_account_id,
         :provider_namespace::text AS provider_namespace
), page AS (
  SELECT candidate.method_id
  FROM commerce.buyer_payment_method AS candidate, input
  WHERE candidate.route = input.route
    AND candidate.buyer_account_id = input.buyer_account_id
    AND candidate.provider_namespace = input.provider_namespace
    AND candidate.livemode = false
  ORDER BY candidate.method_id
  LIMIT 100
)
DELETE FROM commerce.buyer_payment_method AS owned USING input
WHERE owned.route = input.route
  AND owned.buyer_account_id = input.buyer_account_id
  AND owned.provider_namespace = input.provider_namespace
  AND owned.livemode = false
  AND owned.method_id IN (SELECT method_id FROM page)
RETURNING owned.method_id AS id;
