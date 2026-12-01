SELECT source_order_id AS "orderId", source_order_revision AS "orderRevision",
       source_entitlement_id AS "entitlementId", source_entitlement_revision AS "entitlementRevision",
       chapter_id AS "chapterId", chapter_binding_revision AS "chapterBindingRevision",
       settlement_evidence_id AS "settlementEvidenceId", credit_minor::text AS "creditMinor", state
FROM commerce.work_upgrade_credit
WHERE route = :route::integer AND order_id = :order_id::uuid AND buyer_account_id = :buyer_account_id::uuid
ORDER BY source_order_id;
