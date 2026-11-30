WITH input AS NOT MATERIALIZED (
  SELECT :settlement::text AS next_settlement, :time::timestamptz AS written_at,
         :observed_at::timestamptz AS observation_at, :transaction_id::uuid AS receipt_id,
         :record_first_paid::boolean AS record_first_paid
), applied AS (
  UPDATE commerce.purchase_order AS o SET settlement = input.next_settlement,
    payment_intent_id = NULLIF(:payment_intent_id::text, ''),
    amount_tax_minor = CASE WHEN o.settlement <> 'paid' THEN NULLIF(:amount_tax_minor::bigint, -1)
      ELSE o.amount_tax_minor END,
    first_paid_at = CASE WHEN input.record_first_paid AND o.settlement <> 'paid'
      AND input.next_settlement = 'paid' THEN input.observation_at ELSE o.first_paid_at END,
    first_paid_transaction_id = CASE WHEN input.record_first_paid AND o.settlement <> 'paid'
      AND input.next_settlement = 'paid' THEN input.receipt_id ELSE o.first_paid_transaction_id END,
    observed_at = input.observation_at, revision = o.revision + 1,
    updated_at = input.written_at, transaction_id = input.receipt_id
  FROM input
  WHERE o.route = :route::integer AND o.order_id = :id::uuid AND o.revision = :revision::integer
  RETURNING o.*
)
SELECT order_id AS id, buyer_account_id AS "buyerAccountId", offer_id AS "offerId",
       offer_revision AS "offerRevision", target_subject_id AS "targetSubjectId", content_edition::text AS "contentEdition", content_post::text AS "contentPost", work_buyout::text AS "workBuyout", creator_account_id AS "creatorAccountId", title, currency,
       money_unit::text AS "moneyUnit", tax_behavior AS "taxBehavior", unit_amount_minor::text AS "unitAmountMinor", amount_tax_minor::text AS "amountTaxMinor", tax_code AS "taxCode", royalty_basis_points AS "royaltyBasisPoints",
       settlement, checkout_session_id AS "checkoutSessionId", checkout_url AS "checkoutUrl",
       checkout_expires_at::text AS "checkoutExpiresAt", observed_at::text AS "observedAt",
       created_at::text AS "createdAt", revision
FROM applied LIMIT 1;
