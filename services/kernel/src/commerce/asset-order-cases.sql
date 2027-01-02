SELECT order_id, revision, capture->'offer' AS offer, support, gross::text AS paid, refunded::text,
       settlement IS NOT NULL AS settled
FROM commerce.test_asset_order
WHERE book_id=:book AND support IS NOT NULL AND support->>'status'=:status AND order_id>:after::uuid
ORDER BY order_id LIMIT 51;
