INSERT INTO commerce.buyer_payment_profile
  (route, buyer_account_id, provider_namespace, livemode, profile_revision)
VALUES (:route, :buyer_account_id, :provider_namespace, false, :profile_revision)
RETURNING profile_revision AS "profileRevision", first_attempt_at::text AS "firstAttemptAt", customer_id AS "customerId";
