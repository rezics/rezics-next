UPDATE commerce.test_asset_order
SET revision=revision+1,
    support=coalesce(support,'{}'::jsonb) || jsonb_build_object(
      'issue',:issue::text, 'diagnostic',:diagnostic::text, 'status','pending',
      'updatedAt',clock_timestamp(), 'deliverable',:deliverable::boolean
    )
WHERE book_id=:book AND buyer_id=:buyer::uuid AND order_id=:order_id::uuid AND revision=:revision
  AND (support IS NULL OR support->>'status' IN ('details','answered'));
