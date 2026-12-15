-- migrate:up
-- Incomplete original-role coverage must park the exact discovery page.
ALTER TABLE access.erasure_native_blocked DROP CONSTRAINT erasure_native_blocked_reason_check;
ALTER TABLE access.erasure_native_blocked ADD CONSTRAINT erasure_native_blocked_reason_check
  CHECK (reason IN (
    'handle-consumer',
    'membership-terminal-consumer',
    'organization-close-consumer',
    'verification-decision-consumer',
    'verification-reversal-consumer',
    'controller-transition-consumer',
    'rating-controller-projection-custody',
    'organization-cursor-cutover',
    'rate-binding-deployment-coverage',
    'auth-fence-release-witness-unavailable',
    'continuation-barrier-consumer',
    'deletion-local-consumer',
    'native-terminal-consumer',
    'approval-consumer-proof-unavailable',
    'opening-consumer-proof-unavailable',
    'credential-consumer-proof-unavailable',
    'continuation-child-consumer',
    'operator-page-consumer',
    'terminal-inventory',
    'account-discovery-consumer',
    'verification-source-custody',
    'realm-succession-source-custody',
    'live-copy-original-role-coverage'
  ));

-- migrate:down
-- The old constraint can only be restored after every such page has drained.
ALTER TABLE access.erasure_native_blocked DROP CONSTRAINT erasure_native_blocked_reason_check;
ALTER TABLE access.erasure_native_blocked ADD CONSTRAINT erasure_native_blocked_reason_check
  CHECK (reason IN (
    'handle-consumer',
    'membership-terminal-consumer',
    'organization-close-consumer',
    'verification-decision-consumer',
    'verification-reversal-consumer',
    'controller-transition-consumer',
    'rating-controller-projection-custody',
    'organization-cursor-cutover',
    'rate-binding-deployment-coverage',
    'auth-fence-release-witness-unavailable',
    'continuation-barrier-consumer',
    'deletion-local-consumer',
    'native-terminal-consumer',
    'approval-consumer-proof-unavailable',
    'opening-consumer-proof-unavailable',
    'credential-consumer-proof-unavailable',
    'continuation-child-consumer',
    'operator-page-consumer',
    'terminal-inventory',
    'account-discovery-consumer',
    'verification-source-custody',
    'realm-succession-source-custody'
  ));
