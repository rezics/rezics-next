SELECT p.profile_revision AS "profileRevision", p.first_attempt_at::text AS "firstAttemptAt", p.customer_id AS "customerId", p.provider_erased AS "providerErased"
FROM commerce.buyer_payment_profile p
JOIN access.account a ON a.route = p.route AND a.account_id = p.buyer_account_id
JOIN access.erasure e ON e.route = p.route AND e.account_id = p.buyer_account_id
WHERE p.route = :route AND p.buyer_account_id = :buyer_account_id AND p.provider_namespace = :provider_namespace
  AND p.livemode = false AND a.state = 'deleted' AND a.authn_fenced AND e.version = 1
LIMIT 1;
