SELECT c.source_order_id AS id
FROM commerce.work_upgrade_credit c
JOIN commerce.purchase_order s ON s.route = c.route AND s.order_id = c.source_order_id
JOIN commerce.entitlement e ON e.route = c.route AND e.entitlement_id = c.source_entitlement_id
WHERE c.route = :route::integer AND c.order_id = :order_id::uuid AND c.buyer_account_id = :buyer_account_id::uuid
  AND c.state = 'reserved' AND s.buyer_account_id = c.buyer_account_id AND e.account_id = c.buyer_account_id
  AND s.settlement = 'paid' AND s.acquisition_release IS NULL AND e.revoked_at IS NULL AND e.revoke_reason IS NULL
  AND s.revision = c.source_order_revision AND e.revision = c.source_entitlement_revision AND e.order_id = s.order_id
ORDER BY c.source_order_id
FOR SHARE OF s, e;
