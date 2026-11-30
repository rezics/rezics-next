SELECT entitlement_id AS id, order_id AS "orderId", account_id AS "accountId",
       content_edition::text AS "contentEdition", content_post::text AS "contentPost",
       work_buyout::text AS "workBuyout"
FROM commerce.entitlement
WHERE route = :route AND account_id = :buyer_account_id AND target_subject_id = :work_id
  AND work_buyout IS NOT NULL AND work_buyout->>'programmeId' = :programme_id
  AND revoked_at IS NULL AND revoke_reason IS NULL
ORDER BY entitlement_id LIMIT 1;
