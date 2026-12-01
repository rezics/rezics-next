WITH input AS NOT MATERIALIZED (
  SELECT :destination::text AS next_state
), destination AS MATERIALIZED (
  SELECT o.route, o.order_id, o.buyer_account_id
  FROM commerce.purchase_order o CROSS JOIN input i
  WHERE o.route = :route::integer AND o.order_id = :order_id::uuid AND o.buyer_account_id = :buyer_account_id::uuid
    AND o.work_buyout IS NOT NULL
    AND (
      (
        i.next_state = 'consumed' AND o.settlement = 'paid' AND o.acquisition_release IS NULL
        AND EXISTS (
          SELECT 1 FROM commerce.entitlement e
          WHERE e.route = o.route AND e.order_id = o.order_id AND e.account_id = o.buyer_account_id
            AND e.offer_id = o.offer_id AND e.target_subject_id = o.target_subject_id
            AND e.work_buyout = o.work_buyout AND e.revoked_at IS NULL AND e.revoke_reason IS NULL
        )
      )
      OR (i.next_state = 'released' AND o.acquisition_release IS NOT NULL)
    )
  FOR UPDATE OF o
), reserved AS MATERIALIZED (
  SELECT c.*
  FROM commerce.work_upgrade_credit c JOIN destination d USING (route, order_id)
  WHERE c.state = 'reserved'
  ORDER BY c.source_order_id
  FOR UPDATE OF c
), current_sources AS MATERIALIZED (
  SELECT r.source_order_id
  FROM reserved r JOIN destination d USING (route, order_id)
  JOIN commerce.purchase_order s ON s.route = r.route AND s.order_id = r.source_order_id
  JOIN commerce.entitlement e ON e.route = r.route AND e.entitlement_id = r.source_entitlement_id
  CROSS JOIN input i
  WHERE i.next_state = 'consumed'
    AND s.buyer_account_id = d.buyer_account_id AND e.account_id = d.buyer_account_id
    AND s.settlement = 'paid' AND s.acquisition_release IS NULL AND e.revoked_at IS NULL AND e.revoke_reason IS NULL
    AND e.order_id = s.order_id AND s.revision = r.source_order_revision AND e.revision = r.source_entitlement_revision
  ORDER BY r.source_order_id
  FOR UPDATE OF s, e
)
UPDATE commerce.work_upgrade_credit c SET state = i.next_state
FROM reserved r CROSS JOIN input i
WHERE (c.route, c.order_id, c.source_order_id) = (r.route, r.order_id, r.source_order_id)
  AND (i.next_state = 'released' OR (SELECT count(*) FROM current_sources) = (SELECT count(*) FROM reserved))
RETURNING c.source_order_id AS id;
