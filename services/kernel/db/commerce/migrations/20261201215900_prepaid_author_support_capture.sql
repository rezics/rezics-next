-- migrate:up
CREATE TABLE commerce.prepaid_author_support (
  route integer NOT NULL,
  order_id uuid NOT NULL,
  buyer_account_id uuid NOT NULL,
  seller_account_id uuid NOT NULL,
  beneficiary_account_id uuid NOT NULL,
  target_subject_id uuid NOT NULL,
  offer_id uuid NOT NULL,
  offer_revision integer NOT NULL CHECK (offer_revision >= 1),
  transaction_id uuid NOT NULL,
  term text NOT NULL CHECK (term IN ('30-days', '90-days', 'one-year')),
  PRIMARY KEY (route, order_id),
  FOREIGN KEY (route, order_id) REFERENCES commerce.purchase_order (route, order_id) ON DELETE CASCADE,
  CONSTRAINT prepaid_author_support_home CHECK (
    route = get_byte(uuid_send(order_id), 10) * 256 + get_byte(uuid_send(order_id), 11)
    AND substring(uuid_send(order_id) from 11 for 2) = substring(uuid_send(buyer_account_id) from 11 for 2)
    AND substring(uuid_send(offer_id) from 11 for 2) = substring(uuid_send(seller_account_id) from 11 for 2)
    AND buyer_account_id <> seller_account_id
    AND buyer_account_id <> beneficiary_account_id
  )
);

CREATE FUNCTION commerce.guard_prepaid_author_support() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Captured prepaid author support terms are immutable' USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER prepaid_author_support_guard BEFORE UPDATE ON commerce.prepaid_author_support
FOR EACH ROW EXECUTE FUNCTION commerce.guard_prepaid_author_support();

-- migrate:down
-- Forward only: admitted terms remain until Commerce processes the buyer erasure.
