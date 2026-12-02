UPDATE commerce.buyer_payment_profile
SET first_attempt_at = :first_attempt_at
WHERE route = :route AND buyer_account_id = :buyer_account_id AND provider_namespace = :provider_namespace
  AND livemode = false AND profile_revision = :profile_revision AND first_attempt_at IS NULL
RETURNING profile_revision AS "profileRevision", first_attempt_at::text AS "firstAttemptAt", customer_id AS "customerId";
