-- migrate:up
-- One head per enabled native book operation. The head grants no ledger authority.
CREATE TABLE economy.owner_page (
    book_id text NOT NULL,
    lane text NOT NULL CHECK (lane IN ('matches', 'fills', 'expiry', 'market', 'test_funding')),
    scope text NOT NULL,
    lease_id uuid,
    next_run timestamptz NOT NULL,
    after_instrument text,
    credit_asset text,
    credit_expires_at timestamptz,
    PRIMARY KEY (book_id, lane, scope),
    CHECK (CASE WHEN lane IN ('market', 'test_funding') THEN scope ~ '^[0-9a-f]{64}$' ELSE scope = '' END),
    CHECK (lane = 'matches' OR after_instrument IS NULL),
    CHECK (lane = 'expiry' OR credit_asset IS NULL),
    CHECK ((credit_asset IS NULL) = (credit_expires_at IS NULL))
);

-- Leave the resume point on the enrolled recipient, including when its wallet is locked.
ALTER TABLE economy.asset_program_recipient ADD COLUMN expiry_cursor boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX asset_program_expiry_cursor ON economy.asset_program_recipient (book_id)
    WHERE expiry_cursor;

-- The accepted sequence and the book revision remain the authority. A hint can be lost.
ALTER TABLE economy.spot_instrument
    ADD COLUMN wake_sequence bigint,
    ADD COLUMN wake_node text,
    ADD COLUMN wake_at timestamptz,
    ADD CONSTRAINT spot_wake_valid CHECK (
        (wake_at IS NULL) = (wake_node IS NULL)
        AND (wake_node IS NULL OR wake_sequence IS NOT NULL)
        AND (wake_sequence IS NULL OR wake_sequence BETWEEN 1 AND revision)
    );
CREATE INDEX spot_wake_ready ON economy.spot_instrument (book_id, wake_node, wake_at, instrument_id)
    WHERE wake_at IS NOT NULL;

-- migrate:down
DROP INDEX economy.spot_wake_ready;
ALTER TABLE economy.spot_instrument DROP CONSTRAINT spot_wake_valid,
    DROP COLUMN wake_sequence, DROP COLUMN wake_node, DROP COLUMN wake_at;
DROP INDEX economy.asset_program_expiry_cursor;
ALTER TABLE economy.asset_program_recipient DROP COLUMN expiry_cursor;
DROP TABLE economy.owner_page;
