SELECT profile_revision AS "profileRevision", first_attempt_at::text AS "firstAttemptAt", customer_id AS "customerId"
FROM commerce.buyer_payment_profile
WHERE route = :route AND buyer_account_id = :buyer_account_id AND provider_namespace = :provider_namespace
  AND livemode = false
LIMIT 1;
