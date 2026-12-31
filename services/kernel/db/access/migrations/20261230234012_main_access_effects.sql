-- migrate:up
-- Only a fresh relay receipt starts an Access delivery. Its outbox row
-- remains the sole source of the payload until the receiver has committed.
CREATE TABLE access.effect_delivery (
    partition_no integer NOT NULL CHECK (partition_no BETWEEN 0 AND 4095),
    position bigint NOT NULL,
    event_seq integer NOT NULL,
    consumer text COLLATE "C" NOT NULL CHECK (consumer IN ('account_agent', 'suspension_auth')),
    ready_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    retries smallint NOT NULL DEFAULT 0 CHECK (retries BETWEEN 0 AND 9),
    PRIMARY KEY (partition_no, position, event_seq, consumer),
    FOREIGN KEY (partition_no, position, event_seq, consumer)
        REFERENCES core.history_event_consumer (partition_no, position, event_seq, consumer)
);
CREATE INDEX effect_delivery_head
    ON access.effect_delivery (consumer, partition_no, ready_at, position, event_seq);

-- One live lease per original effects queue partition. No home remains
-- after its final receipt. Admission and retirement serialize on this key.
CREATE TABLE access.effect_delivery_home (
    consumer text COLLATE "C" NOT NULL CHECK (consumer IN ('account_agent', 'suspension_auth')),
    partition_no integer NOT NULL CHECK (partition_no BETWEEN 0 AND 4095),
    next_attempt timestamptz NOT NULL,
    lease uuid,
    PRIMARY KEY (consumer, partition_no)
);
CREATE INDEX effect_delivery_due ON access.effect_delivery_home (consumer, next_attempt, partition_no);

-- migrate:down
DO $$ BEGIN
    RAISE EXCEPTION 'Pending Access deliveries must survive code rollback';
END $$;
