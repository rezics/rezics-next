DELETE FROM commerce.buyer_payment_setup
WHERE route = :route AND buyer_account_id = :buyer_account_id AND provider_namespace = :provider_namespace
  AND livemode = false AND setup_id IN (
    SELECT setup_id FROM commerce.buyer_payment_setup
    WHERE route = :route AND buyer_account_id = :buyer_account_id AND provider_namespace = :provider_namespace
      AND livemode = false
    ORDER BY setup_id
    LIMIT 100
  )
RETURNING setup_id AS id;
