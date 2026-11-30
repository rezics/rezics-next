SELECT order_id AS id, buyer_account_id AS "buyerAccountId",
       content_edition::text AS "contentEdition", content_post::text AS "contentPost",
       work_buyout::text AS "workBuyout"
FROM commerce.purchase_order
WHERE route = :route AND buyer_account_id = :buyer_account_id AND target_subject_id = :work_id
  AND work_buyout IS NOT NULL AND work_buyout->>'programmeId' = :programme_id
  AND acquisition_release IS NULL
ORDER BY order_id LIMIT 1;
