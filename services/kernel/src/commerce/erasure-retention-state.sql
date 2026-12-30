WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :account_id::uuid AS account_id
)
SELECT EXISTS (
  SELECT FROM commerce.purchase_order_retained r
  WHERE (r.route,r.buyer_account_id)=(i.route,i.account_id)
) AS present,
EXISTS (
  SELECT FROM access.erasure_acknowledgement a
  WHERE (a.route,a.account_id)=(i.route,i.account_id)
    AND a.participant='commerce' AND a.outcome='erased'
    AND jsonb_array_length(a.retained)=1
    AND a.retained->0->>'store'='commerce.purchase_order_retained'
) AS acknowledged
FROM input i;
