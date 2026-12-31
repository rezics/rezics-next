-- Advance over at most 100 raw keys, including products excluded from creator sales.
SELECT route, order_id, work_buyout IS NULL AS eligible FROM commerce.purchase_order
WHERE route BETWEEN :first_route::integer AND :first_route::integer + 15
  AND (route, order_id) > (:after_route::integer, :after_order::uuid)
ORDER BY route, order_id LIMIT 100;
