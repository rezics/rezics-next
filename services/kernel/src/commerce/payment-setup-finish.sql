UPDATE commerce.buyer_payment_setup
SET state = :state, setup_intent_id = NULL
WHERE route = :route AND buyer_account_id = :buyer_account_id AND provider_namespace = :provider_namespace
  AND livemode = false AND setup_id = :setup_id AND state = 'pending' AND setup_intent_id = :setup_intent_id
RETURNING setup_id AS id, profile_revision AS "profileRevision", first_attempt_at::text AS "firstAttemptAt",
          setup_intent_id AS "setupIntentId", state;
