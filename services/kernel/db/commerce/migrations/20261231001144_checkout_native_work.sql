-- migrate:up
-- The trigger fingerprint survives for redelivery. Only unfinished work holds
-- routing operands. No Checkout response, buyer, seller or error text is copied.
CREATE TABLE commerce.checkout_work (
    trigger_key text PRIMARY KEY CHECK (trigger_key ~ '^[a-f0-9]{64}$'),
    kind text NOT NULL CHECK (kind IN ('event','repair','reconcile','expiry','royalty')),
    ordinal bigint GENERATED ALWAYS AS IDENTITY,
    intent text,
    order_id uuid,
    route integer GENERATED ALWAYS AS
        (get_byte(uuid_send(order_id),10)*256 + get_byte(uuid_send(order_id),11)) STORED,
    payload jsonb,
    session_lane text CHECK (session_lane ~ '^[a-f0-9]{64}$'),
    next_run timestamptz,
    lease_id uuid,
    attempt integer NOT NULL DEFAULT 0 CHECK (attempt >= 0),
    finished_at timestamptz,
    failure text CHECK (failure IN ('mismatch','unavailable','command')),
    CHECK (lease_id IS NULL OR next_run IS NOT NULL),
    CHECK (
      (finished_at IS NULL AND intent IS NOT NULL AND failure IS NULL
       AND (order_id IS NOT NULL OR (kind = 'event' AND payload IS NOT NULL))
       AND (next_run IS NOT NULL OR session_lane IS NOT NULL))
      OR
      (finished_at IS NOT NULL AND intent IS NULL AND order_id IS NULL AND payload IS NULL
       AND session_lane IS NULL AND next_run IS NULL)
    ),
    CHECK (session_lane IS NULL OR (kind <> 'royalty' AND order_id IS NOT NULL AND payload IS NULL))
);

CREATE INDEX checkout_work_due ON commerce.checkout_work (next_run,ordinal) WHERE next_run IS NOT NULL;
CREATE INDEX checkout_work_failures ON commerce.checkout_work (finished_at,ordinal) WHERE failure IS NOT NULL;
CREATE INDEX checkout_work_order ON commerce.checkout_work (route,order_id,ordinal) WHERE order_id IS NOT NULL;
CREATE UNIQUE INDEX checkout_work_active_session ON commerce.checkout_work (session_lane)
    WHERE session_lane IS NOT NULL AND next_run IS NOT NULL;
CREATE INDEX checkout_work_waiting ON commerce.checkout_work (session_lane,ordinal)
    WHERE session_lane IS NOT NULL AND next_run IS NULL;

-- migrate:down
DROP TABLE commerce.checkout_work;
