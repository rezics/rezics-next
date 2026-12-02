UPDATE commerce.buyer_payment_method
SET state = 'removing'
WHERE route = :route AND buyer_account_id = :buyer_account_id AND provider_namespace = :provider_namespace
  AND livemode = false AND method_id = :method_id AND state = 'ready'
RETURNING method_id AS id, payment_method_id AS "paymentMethodId", state;
