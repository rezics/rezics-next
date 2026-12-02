DELETE FROM commerce.buyer_payment_method
WHERE route = :route AND buyer_account_id = :buyer_account_id AND provider_namespace = :provider_namespace
  AND livemode = false AND method_id IN (
    SELECT method_id FROM commerce.buyer_payment_method
    WHERE route = :route AND buyer_account_id = :buyer_account_id AND provider_namespace = :provider_namespace
      AND livemode = false
    ORDER BY method_id
    LIMIT 100
  )
RETURNING method_id AS id;
