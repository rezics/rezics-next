SELECT setup_id AS id, profile_revision AS "profileRevision", first_attempt_at::text AS "firstAttemptAt",
       setup_intent_id AS "setupIntentId", state
FROM commerce.buyer_payment_setup
WHERE route = :route AND buyer_account_id = :buyer_account_id AND provider_namespace = :provider_namespace
  AND livemode = false AND request_key_hash = :request_key_hash
LIMIT 1;
