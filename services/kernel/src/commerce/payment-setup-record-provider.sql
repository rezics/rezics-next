UPDATE commerce.buyer_payment_setup
SET setup_intent_id = :setup_intent_id
WHERE route = :route AND buyer_account_id = :buyer_account_id AND provider_namespace = :provider_namespace
  AND livemode = false AND setup_id = :setup_id AND state = 'pending' AND first_attempt_at IS NOT NULL
  AND setup_intent_id IS NULL
RETURNING setup_id AS id, profile_revision AS "profileRevision", first_attempt_at::text AS "firstAttemptAt",
          setup_intent_id AS "setupIntentId", state;
