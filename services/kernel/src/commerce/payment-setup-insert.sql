INSERT INTO commerce.buyer_payment_setup (route, buyer_account_id, provider_namespace, livemode,
  profile_revision, setup_id, request_key_hash, consented_at, consent_terms, state)
VALUES (:route, :buyer_account_id, :provider_namespace, false, :profile_revision, :setup_id,
  :request_key_hash, :consented_at, 'on-session-reuse-v1', 'pending')
RETURNING setup_id AS id, profile_revision AS "profileRevision", first_attempt_at::text AS "firstAttemptAt",
          setup_intent_id AS "setupIntentId", state;
