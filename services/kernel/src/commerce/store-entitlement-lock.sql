SELECT entitlement_id AS id, account_id AS "accountId", order_id AS "orderId", offer_id AS "offerId",
       target_subject_id AS "targetSubjectId", content_edition::text AS "contentEdition", content_post::text AS "contentPost", work_buyout::text AS "workBuyout", granted_at::text AS "grantedAt", revoked_at::text AS "revokedAt",
       revoke_reason AS "revokeReason", revision FROM commerce.entitlement WHERE route = :route AND order_id = :order_id FOR UPDATE;
