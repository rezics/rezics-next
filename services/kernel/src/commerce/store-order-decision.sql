WITH input AS NOT MATERIALIZED (
  SELECT :settlement::text AS next_settlement, :time::timestamptz AS written_at,
         :observed_at::timestamptz AS observation_at, :transaction_id::uuid AS receipt_id,
         :record_first_paid::boolean AS record_first_paid,
         NULLIF(:paid_disposition::text, '') AS disposition, :claimed_refresh::boolean AS claimed_refresh
), disposition AS NOT MATERIALIZED (
  SELECT o.route, o.order_id, o.revision,
         input.disposition IS NOT NULL AND input.next_settlement = 'paid'
           AND (o.first_paid_at IS NOT NULL OR (input.record_first_paid AND o.settlement <> 'paid'))
           AND (input.claimed_refresh OR o.paid_disposition_at IS NULL
                OR input.observation_at >= o.paid_disposition_at) AS applies
  FROM commerce.purchase_order o CROSS JOIN input
  WHERE o.route = :route::integer AND o.order_id = :id::uuid AND o.revision = :revision::integer
), applied AS (
  UPDATE commerce.purchase_order AS o SET settlement = input.next_settlement,
    payment_intent_id = NULLIF(:payment_intent_id::text, ''),
    amount_tax_minor = CASE WHEN o.settlement <> 'paid' THEN NULLIF(:amount_tax_minor::bigint, -1)
      ELSE o.amount_tax_minor END,
    first_paid_at = CASE WHEN input.record_first_paid AND o.settlement <> 'paid'
      AND input.next_settlement = 'paid' THEN input.observation_at ELSE o.first_paid_at END,
    first_paid_transaction_id = CASE WHEN input.record_first_paid AND o.settlement <> 'paid'
      AND input.next_settlement = 'paid' THEN input.receipt_id ELSE o.first_paid_transaction_id END,
    paid_disposition = CASE WHEN disposition.applies THEN input.disposition ELSE o.paid_disposition END,
    paid_disposition_at = CASE WHEN disposition.applies THEN input.observation_at ELSE o.paid_disposition_at END,
    observed_at = input.observation_at, revision = o.revision + 1,
    updated_at = input.written_at, transaction_id = input.receipt_id
  FROM input CROSS JOIN disposition
  WHERE (o.route, o.order_id, o.revision) = (disposition.route, disposition.order_id, disposition.revision)
  RETURNING o.*
)
SELECT order_id AS id, buyer_account_id AS "buyerAccountId", offer_id AS "offerId",
       offer_revision AS "offerRevision", target_subject_id AS "targetSubjectId", content_edition::text AS "contentEdition", content_post::text AS "contentPost", work_buyout::text AS "workBuyout", creator_account_id AS "creatorAccountId", title, currency,
       money_unit::text AS "moneyUnit", tax_behavior AS "taxBehavior", unit_amount_minor::text AS "unitAmountMinor", amount_tax_minor::text AS "amountTaxMinor", tax_code AS "taxCode", royalty_basis_points AS "royaltyBasisPoints",
       settlement, checkout_session_id AS "checkoutSessionId", checkout_url AS "checkoutUrl",
       checkout_expires_at::text AS "checkoutExpiresAt", observed_at::text AS "observedAt",
       created_at::text AS "createdAt", revision
FROM applied LIMIT 1;
