SELECT method_id AS id, payment_method_id AS "paymentMethodId", state
FROM commerce.buyer_payment_method
WHERE route = :route AND buyer_account_id = :buyer_account_id AND provider_namespace = :provider_namespace
  AND livemode = false AND state <> 'removed'
ORDER BY method_id
LIMIT 8;
