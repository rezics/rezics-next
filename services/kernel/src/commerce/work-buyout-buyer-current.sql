-- A buyer-home point seek can distinguish ambiguity without walking purchase history.
SELECT entitlement_id AS id, revision, granted_at::text AS "grantedAt", work_buyout AS terms
FROM commerce.entitlement
WHERE route = :route AND account_id = :account_id AND target_subject_id = :work_id
  AND work_buyout IS NOT NULL AND work_buyout->>'programmeId' = :programme_id
  AND revoked_at IS NULL AND revoke_reason IS NULL
ORDER BY entitlement_id LIMIT 2;
