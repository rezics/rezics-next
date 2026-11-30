WITH input AS NOT MATERIALIZED (
  SELECT :observed_at::timestamptz AS observation_at, :at::timestamptz AS written_at,
         :transaction_id::uuid AS receipt_id, NULLIF(:paid_disposition::text, '') AS disposition,
         :claimed_refresh::boolean AS claimed_refresh, :has_other_metadata::boolean AS has_other_metadata
), disposition AS NOT MATERIALIZED (
  SELECT o.route, o.order_id, o.revision, o.paid_disposition,
         input.disposition IS NOT NULL AND o.first_paid_at IS NOT NULL
           AND (input.claimed_refresh OR o.paid_disposition_at IS NULL
                OR input.observation_at >= o.paid_disposition_at) AS applies
  FROM commerce.purchase_order o CROSS JOIN input
  WHERE o.route = :route::integer AND o.order_id = :id::uuid AND o.revision = :revision::integer
), applied AS (
  UPDATE commerce.purchase_order AS o SET
    observed_at = input.observation_at, updated_at = input.written_at, revision = o.revision + 1,
    transaction_id = input.receipt_id,
    paid_disposition = CASE WHEN disposition.applies THEN input.disposition ELSE o.paid_disposition END,
    paid_disposition_at = CASE WHEN disposition.applies THEN input.observation_at ELSE o.paid_disposition_at END
  FROM input CROSS JOIN disposition
  WHERE (o.route, o.order_id, o.revision) = (disposition.route, disposition.order_id, disposition.revision)
    AND (input.has_other_metadata OR
         (disposition.applies AND disposition.paid_disposition IS DISTINCT FROM input.disposition))
  RETURNING o.revision
)
SELECT revision FROM applied LIMIT 1;
