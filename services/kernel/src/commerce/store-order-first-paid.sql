SELECT first_paid_at::text AS "firstPaidAt", first_paid_transaction_id AS "transactionId",
       paid_disposition AS "paidDisposition", paid_disposition_at::text AS "dispositionAt"
FROM commerce.purchase_order
WHERE route = :route::integer AND order_id = :order_id::uuid AND buyer_account_id = :buyer_account_id::uuid
  AND creator_account_id = :creator_account_id::uuid AND offer_id = :offer_id::uuid
  AND offer_revision = :offer_revision::integer AND settlement = 'paid'
  AND first_paid_at IS NOT NULL AND first_paid_transaction_id IS NOT NULL;
