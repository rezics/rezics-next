-- migrate:up
ALTER TABLE commerce.purchase_order
  ADD COLUMN first_paid_at timestamptz,
  ADD COLUMN first_paid_transaction_id uuid,
  ADD CONSTRAINT purchase_order_first_paid_check CHECK (
    (first_paid_at IS NULL AND first_paid_transaction_id IS NULL)
    OR (first_paid_at IS NOT NULL AND first_paid_transaction_id IS NOT NULL AND settlement = 'paid')
  );

CREATE FUNCTION commerce.guard_order_first_paid() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.first_paid_at IS NOT NULL OR NEW.first_paid_transaction_id IS NOT NULL THEN
      RAISE EXCEPTION 'Initial order cannot supply a first paid receipt' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  IF (NEW.first_paid_at, NEW.first_paid_transaction_id)
     IS DISTINCT FROM (OLD.first_paid_at, OLD.first_paid_transaction_id)
     AND (
       OLD.first_paid_at IS NOT NULL OR OLD.settlement = 'paid' OR NEW.settlement <> 'paid'
       OR NEW.checkout_session_id IS NULL OR NEW.payment_intent_id IS NULL OR NEW.amount_tax_minor IS NULL
       OR NEW.first_paid_at IS DISTINCT FROM NEW.observed_at
       OR NEW.first_paid_transaction_id IS DISTINCT FROM NEW.transaction_id
     ) THEN
    RAISE EXCEPTION 'First paid receipt requires the original paid transition and is immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER order_first_paid_guard
BEFORE INSERT OR UPDATE OF first_paid_at, first_paid_transaction_id ON commerce.purchase_order
FOR EACH ROW EXECUTE FUNCTION commerce.guard_order_first_paid();

-- migrate:down
-- Forward only: do not erase a recorded first paid receipt.
