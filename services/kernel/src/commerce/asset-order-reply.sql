UPDATE commerce.test_asset_order
SET revision=revision+1,
    support=support || jsonb_build_object('status',:status::text,'updatedAt',clock_timestamp(),'reply',:reply::text)
WHERE book_id=:book AND order_id=:order_id::uuid AND revision=:revision AND support->>'status'='pending';
