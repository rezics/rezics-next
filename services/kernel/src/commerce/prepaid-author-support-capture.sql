WITH candidate AS MATERIALIZED (
  SELECT o.route, o.order_id, o.buyer_account_id, o.creator_account_id AS seller_account_id,
         :beneficiary_account_id::uuid AS beneficiary_account_id, o.target_subject_id, o.offer_id, o.offer_revision,
         o.transaction_id, :term::text AS term
  FROM commerce.purchase_order o
  WHERE o.route = :route AND o.order_id = :order_id AND o.buyer_account_id = :buyer_account_id
    AND o.creator_account_id = :seller_account_id AND o.target_subject_id = :target_subject_id
    AND o.offer_id = :offer_id AND o.offer_revision = :offer_revision AND o.transaction_id = :transaction_id
    AND o.settlement = 'pending' AND o.revision = 1 AND o.checkout_session_id IS NULL
    AND o.checkout_url IS NULL AND o.payment_intent_id IS NULL AND o.acquisition_release IS NULL
    AND o.content_edition IS NULL AND o.content_post IS NULL AND o.work_buyout IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM commerce.erasure_progress e
      WHERE e.route = o.route AND e.account_id = o.buyer_account_id
    )
), inserted AS (
  INSERT INTO commerce.prepaid_author_support (
    route, order_id, buyer_account_id, seller_account_id, beneficiary_account_id, target_subject_id,
    offer_id, offer_revision, transaction_id, term
  )
  SELECT route, order_id, buyer_account_id, seller_account_id, beneficiary_account_id, target_subject_id,
         offer_id, offer_revision, transaction_id, term
  FROM candidate
  ON CONFLICT (route, order_id) DO NOTHING
  RETURNING order_id
)
SELECT EXISTS (SELECT 1 FROM inserted) OR EXISTS (
  SELECT 1 FROM candidate c
  JOIN commerce.prepaid_author_support t USING (route, order_id)
  WHERE (t.buyer_account_id, t.seller_account_id, t.beneficiary_account_id, t.target_subject_id,
         t.offer_id, t.offer_revision, t.transaction_id, t.term) =
        (c.buyer_account_id, c.seller_account_id, c.beneficiary_account_id, c.target_subject_id,
         c.offer_id, c.offer_revision, c.transaction_id, c.term)
) AS captured;
