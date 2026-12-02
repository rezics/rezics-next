UPDATE commerce.buyer_payment_setup
SET first_attempt_at = :first_attempt_at
WHERE route = :route AND buyer_account_id = :buyer_account_id AND provider_namespace = :provider_namespace
  AND livemode = false AND setup_id = :setup_id AND state = 'pending' AND first_attempt_at IS NULL
RETURNING setup_id AS id, profile_revision AS "profileRevision", first_attempt_at::text AS "firstAttemptAt",
          setup_intent_id AS "setupIntentId", state;
