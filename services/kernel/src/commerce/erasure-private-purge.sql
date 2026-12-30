-- The delete trigger retires the seller and beneficiary inverse keys together.
-- The payment, its disposition and the unrelated buyer's entitlements survive.
WITH input AS NOT MATERIALIZED (
  SELECT :account_id::uuid AS account_id, :home::integer AS home
), page AS MATERIALIZED (
  SELECT (r.locator->>0)::integer AS route, (r.locator->>1)::uuid AS order_id
  FROM commerce.erasure_role r, input i
  WHERE r.account_id = i.account_id AND r.source = 'prepaid_author_support'
    AND r.partition_no = i.home
  ORDER BY r.locator LIMIT 100
), removed AS (
  DELETE FROM commerce.prepaid_author_support s USING input i, page p
  WHERE s.route = p.route AND s.order_id = p.order_id AND (s.route >> 4) = i.home
    AND i.account_id IN (s.seller_account_id, s.beneficiary_account_id)
  RETURNING s.order_id
)
SELECT (SELECT count(*)::integer FROM page) AS observed,
       (SELECT count(*)::integer FROM removed) AS purged LIMIT 1;
