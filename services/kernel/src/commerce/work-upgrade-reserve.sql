WITH purchase AS MATERIALIZED (
  SELECT o.route, o.order_id, o.buyer_account_id, o.creator_account_id, o.currency, o.money_unit, o.target_subject_id AS work_id
  FROM commerce.purchase_order o
  WHERE o.route = :route::integer AND o.order_id = :order_id::uuid AND o.buyer_account_id = :buyer_account_id::uuid
    AND o.creator_account_id = :creator_account_id::uuid AND o.target_subject_id = :work_id::uuid
    AND o.work_buyout = :work_buyout::text::jsonb AND o.revision = 1
    AND o.offer_id = :offer_id::uuid AND o.offer_revision = :offer_revision::integer
    AND o.currency = :currency::text AND o.money_unit = :money_unit::text::jsonb
    AND o.unit_amount_minor = :order_amount_minor::bigint
    AND o.settlement = 'pending' AND o.checkout_session_id IS NULL AND o.acquisition_release IS NULL
  FOR UPDATE
), proposed AS MATERIALIZED (
  SELECT *
  FROM jsonb_to_recordset(:contributions::jsonb) AS x(
    chapter_id uuid, source_order_id uuid, source_order_revision integer, source_entitlement_id uuid,
    source_entitlement_revision integer, settlement_evidence_id text, chapter_binding_revision text, credit_minor bigint
  )
), admitted AS MATERIALIZED (
  SELECT p.route, p.order_id, p.buyer_account_id, p.work_id, x.*
  FROM purchase p
  JOIN commerce.purchase_order s ON s.route = p.route
  JOIN proposed x ON s.order_id = x.source_order_id
  JOIN commerce.entitlement e ON e.route = p.route AND e.entitlement_id = x.source_entitlement_id
  WHERE s.buyer_account_id = p.buyer_account_id AND e.account_id = p.buyer_account_id
    AND s.creator_account_id = p.creator_account_id AND e.order_id = s.order_id AND e.offer_id = s.offer_id
    AND e.target_subject_id = s.target_subject_id
    AND s.settlement = 'paid' AND s.acquisition_release IS NULL AND e.revoked_at IS NULL AND e.revoke_reason IS NULL
    AND s.revision = x.source_order_revision AND e.revision = x.source_entitlement_revision
    AND s.currency = p.currency AND s.money_unit = p.money_unit AND x.credit_minor BETWEEN 1 AND s.unit_amount_minor
    AND (s.content_post IS NOT NULL OR s.content_edition IS NOT NULL)
    AND e.content_post IS NOT DISTINCT FROM s.content_post AND e.content_edition IS NOT DISTINCT FROM s.content_edition
  ORDER BY s.order_id
  FOR UPDATE OF s, e
)
INSERT INTO commerce.work_upgrade_credit (
  route, order_id, buyer_account_id, ordinal, source_order_id, work_id, programme_id, chapter_id,
  source_order_revision, source_entitlement_id, source_entitlement_revision,
  settlement_evidence_id, chapter_binding_revision, credit_minor, state
)
SELECT route, order_id, buyer_account_id, row_number() OVER (ORDER BY source_order_id),
       source_order_id, work_id, :programme_id::uuid, chapter_id,
       source_order_revision, source_entitlement_id, source_entitlement_revision,
       settlement_evidence_id, chapter_binding_revision, credit_minor, 'reserved'
FROM admitted
WHERE (SELECT count(*) FROM admitted) = (SELECT count(*) FROM proposed)
  AND (SELECT sum(credit_minor) FROM proposed) = :credit_minor::bigint
ORDER BY source_order_id
RETURNING source_order_id AS id;
