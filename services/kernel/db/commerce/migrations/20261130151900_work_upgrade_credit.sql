-- migrate:up
CREATE TABLE commerce.work_upgrade_credit (
  route integer NOT NULL,
  order_id uuid NOT NULL,
  buyer_account_id uuid NOT NULL,
  ordinal bigint NOT NULL CHECK (ordinal > 0),
  source_order_id uuid NOT NULL,
  work_id uuid NOT NULL,
  programme_id uuid NOT NULL,
  chapter_id uuid NOT NULL,
  source_order_revision integer NOT NULL CHECK (source_order_revision > 0),
  source_entitlement_id uuid NOT NULL,
  source_entitlement_revision integer NOT NULL CHECK (source_entitlement_revision > 0),
  settlement_evidence_id text NOT NULL CHECK (char_length(settlement_evidence_id) BETWEEN 1 AND 256),
  chapter_binding_revision text NOT NULL CHECK (char_length(chapter_binding_revision) BETWEEN 1 AND 256),
  credit_minor bigint NOT NULL CHECK (credit_minor BETWEEN 1 AND 99999999),
  state text NOT NULL CHECK (state IN ('reserved', 'consumed', 'released')),
  CONSTRAINT work_upgrade_credit_pkey PRIMARY KEY (route, order_id, source_order_id),
  CONSTRAINT work_upgrade_credit_order_fkey FOREIGN KEY (route, order_id)
    REFERENCES commerce.purchase_order(route, order_id) ON DELETE CASCADE,
  CONSTRAINT work_upgrade_credit_source_home CHECK (
    route = get_byte(uuid_send(buyer_account_id), 10) * 256 + get_byte(uuid_send(buyer_account_id), 11)
    AND route = get_byte(uuid_send(source_order_id), 10) * 256 + get_byte(uuid_send(source_order_id), 11)
    AND route = get_byte(uuid_send(source_entitlement_id), 10) * 256 + get_byte(uuid_send(source_entitlement_id), 11)
    AND order_id <> source_order_id
  )
);
CREATE UNIQUE INDEX work_upgrade_credit_live_source
  ON commerce.work_upgrade_credit (route, source_order_id) WHERE state <> 'released';

CREATE UNIQUE INDEX work_upgrade_credit_live_chapter
  ON commerce.work_upgrade_credit (route, buyer_account_id, work_id, chapter_id) WHERE state <> 'released';
-- Every atomic reserve inserts ordinal one, even when concurrent quotes use disjoint chapter sets.
CREATE UNIQUE INDEX work_upgrade_credit_one_quote
  ON commerce.work_upgrade_credit (route, order_id) WHERE ordinal = 1;

-- migrate:down
-- Forward only: committed credit claims are captured consideration.
