-- migrate:up
ALTER TABLE commerce.purchase_order
  ADD COLUMN work_credit_funded_binding text,
  ADD CONSTRAINT purchase_order_work_credit_funded_check CHECK (
    work_credit_funded_binding IS NULL OR (
      work_credit_funded_binding ~ '^[a-f0-9]{64}$'
      AND work_buyout IS NOT NULL AND settlement = 'paid' AND acquisition_release IS NULL
      AND checkout_session_id IS NULL AND payment_intent_id IS NULL
      AND amount_tax_minor IS NULL AND observed_at IS NULL
    )
  );

CREATE FUNCTION commerce.guard_work_credit_funded() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.work_credit_funded_binding IS NOT NULL THEN
      RAISE EXCEPTION 'Initial order cannot supply a credit-funded Work receipt' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.work_credit_funded_binding IS DISTINCT FROM OLD.work_credit_funded_binding
     AND (
       OLD.work_credit_funded_binding IS NOT NULL OR OLD.settlement <> 'pending' OR OLD.revision <> 1
       OR NEW.revision <> 2 OR NEW.transaction_id IS DISTINCT FROM OLD.transaction_id
     ) THEN
    RAISE EXCEPTION 'Credit-funded Work receipt requires original order creation and is immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER order_work_credit_funded_guard
BEFORE INSERT OR UPDATE OF work_credit_funded_binding ON commerce.purchase_order
FOR EACH ROW EXECUTE FUNCTION commerce.guard_work_credit_funded();

-- migrate:down
-- Forward only: do not erase native Work fulfilment evidence.
