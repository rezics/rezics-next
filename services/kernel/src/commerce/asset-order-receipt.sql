SELECT *
FROM commerce.test_asset_order
WHERE book_id=:book AND buyer_id=:buyer::uuid AND order_id=:order_id::uuid;
