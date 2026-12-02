INSERT INTO commerce.buyer_payment_method (route, buyer_account_id, provider_namespace, livemode,
  profile_revision, method_id, setup_id, payment_method_id, state)
VALUES (:route, :buyer_account_id, :provider_namespace, false, :profile_revision, :method_id, :setup_id,
  :payment_method_id, 'ready')
RETURNING method_id AS id;
