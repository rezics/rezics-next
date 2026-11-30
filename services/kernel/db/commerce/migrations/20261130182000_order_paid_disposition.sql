-- migrate:up
ALTER TABLE commerce.purchase_order
  ADD COLUMN paid_disposition text,
  ADD COLUMN paid_disposition_at timestamptz,
  ADD CONSTRAINT purchase_order_paid_disposition_check CHECK (
    (paid_disposition IS NULL AND paid_disposition_at IS NULL)
    OR (paid_disposition IS NOT NULL AND paid_disposition IN ('confirmed', 'refund', 'dispute')
      AND paid_disposition_at IS NOT NULL AND isfinite(paid_disposition_at) AND first_paid_at IS NOT NULL)
  );

-- migrate:down
-- Forward only: the recorded payment disposition is financial evidence.
