UPDATE commerce.buyer_payment_method
SET state = 'removed', payment_method_id = NULL
WHERE route = :route AND buyer_account_id = :buyer_account_id AND provider_namespace = :provider_namespace
  AND livemode = false AND method_id = :method_id AND state = 'removing' AND payment_method_id = :payment_method_id
RETURNING method_id AS id;
