-- The original create command owns access, the acquisition slot, and the source locks.
UPDATE commerce.purchase_order AS o SET settlement = 'paid',
  work_credit_funded_binding = :binding::text, revision = o.revision + 1
WHERE o.route = :route::integer AND o.order_id = :order_id::uuid
  AND o.buyer_account_id = :buyer_account_id::uuid AND o.creator_account_id = :creator_account_id::uuid
  AND o.offer_id = :offer_id::uuid AND o.offer_revision = :offer_revision::integer
  AND o.revision = 1 AND o.transaction_id = :transaction_id::uuid
  AND o.target_subject_id = :work_id::uuid AND o.work_buyout = :work_buyout::text::jsonb
  AND o.work_credit_funded_binding IS NULL
  AND o.settlement = 'pending' AND o.checkout_session_id IS NULL AND o.payment_intent_id IS NULL
  AND o.amount_tax_minor IS NULL AND o.acquisition_release IS NULL
  AND o.unit_amount_minor = (
    SELECT sum(c.credit_minor)
    FROM commerce.work_upgrade_credit c
    WHERE (c.route, c.order_id, c.buyer_account_id) = (o.route, o.order_id, o.buyer_account_id)
      AND c.state = 'reserved'
  )
  AND NOT EXISTS (
    SELECT 1 FROM commerce.checkout_creation_attempt a WHERE (a.route, a.order_id) = (o.route, o.order_id)
  )
RETURNING o.revision;
