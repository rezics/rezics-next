DELETE FROM commerce.buyer_payment_profile
WHERE route = :route AND buyer_account_id = :buyer_account_id AND provider_namespace = :provider_namespace
  AND livemode = false AND profile_revision = :profile_revision
  AND provider_erased
RETURNING profile_revision AS "profileRevision";
