UPDATE commerce.buyer_payment_profile
SET provider_erased = true, customer_id = NULL
WHERE route = :route AND buyer_account_id = :buyer_account_id AND provider_namespace = :provider_namespace
  AND livemode = false AND profile_revision = :profile_revision AND NOT provider_erased
RETURNING profile_revision AS "profileRevision";
