-- migrate:up
CREATE TABLE economy.inference_price (
    book_id text NOT NULL,
    price_version text NOT NULL,
    asset_id text NOT NULL,
    recipient_id uuid NOT NULL,
    model text NOT NULL,
    input_per_million bigint NOT NULL CHECK (input_per_million >= 0),
    output_per_million bigint NOT NULL CHECK (output_per_million >= 0),
    PRIMARY KEY (book_id, price_version),
    FOREIGN KEY (book_id, asset_id) REFERENCES economy.asset (book_id, asset_id),
    CHECK (input_per_million > 0 OR output_per_million > 0)
);

CREATE TABLE economy.inference (
    book_id text NOT NULL,
    quote_id uuid NOT NULL,
    account_id uuid NOT NULL,
    purpose text NOT NULL CHECK (purpose IN ('book_plan', 'book_shortlist', 'book_preview', 'feed_tuning', 'list_order')),
    request_hash text NOT NULL,
    price_version text NOT NULL,
    max_input_tokens integer NOT NULL CHECK (max_input_tokens > 0),
    max_output_tokens integer NOT NULL CHECK (max_output_tokens > 0),
    maximum bigint NOT NULL CHECK (maximum > 0),
    expires_at timestamp(3) with time zone NOT NULL,
    command_hash text,
    reserved_at timestamp(3) with time zone,
    review_at timestamp(3) with time zone,
    status text NOT NULL DEFAULT 'quoted',
    input_tokens integer,
    output_tokens integer,
    cost bigint,
    operator_id uuid,
    evidence_id uuid,
    resolved_at timestamp(3) with time zone,
    PRIMARY KEY (book_id, quote_id),
    FOREIGN KEY (book_id, price_version) REFERENCES economy.inference_price (book_id, price_version),
    CONSTRAINT inference_reservation CHECK (
        (status = 'quoted') = (command_hash IS NULL)
        AND (status IN ('quoted', 'declined_balance', 'declined_limit')) = (reserved_at IS NULL)
        AND (reserved_at IS NULL) = (review_at IS NULL)
    ),
    CONSTRAINT inference_review CHECK ((operator_id IS NULL) = (evidence_id IS NULL) AND
        (operator_id IS NULL OR resolved_at IS NOT NULL)),
    CONSTRAINT inference_settlement CHECK (
        (status IN ('quoted', 'reserved', 'uncertain') AND input_tokens IS NULL AND output_tokens IS NULL AND cost IS NULL AND resolved_at IS NULL)
        OR (status IN ('released', 'declined_balance', 'declined_limit') AND input_tokens IS NULL AND output_tokens IS NULL AND cost IS NOT NULL AND cost = 0 AND resolved_at IS NOT NULL)
        OR (status = 'captured' AND input_tokens IS NOT NULL AND input_tokens >= 0 AND output_tokens IS NOT NULL AND output_tokens >= 0
            AND cost IS NOT NULL AND cost BETWEEN 0 AND maximum AND resolved_at IS NOT NULL)
    )
);

CREATE TRIGGER inference_price_immutable BEFORE DELETE OR UPDATE ON economy.inference_price
    FOR EACH ROW EXECUTE FUNCTION economy.reject_history_edit();
CREATE TRIGGER inference_terms_immutable BEFORE UPDATE OF book_id, quote_id, account_id, purpose, request_hash,
    price_version, max_input_tokens, max_output_tokens, maximum, expires_at ON economy.inference
    FOR EACH ROW EXECUTE FUNCTION economy.reject_history_edit();
CREATE TRIGGER inference_reservation_immutable BEFORE DELETE OR UPDATE OF command_hash, reserved_at ON economy.inference
    FOR EACH ROW WHEN (OLD.command_hash IS NOT NULL) EXECUTE FUNCTION economy.reject_history_edit();
CREATE TRIGGER inference_receipt_immutable BEFORE UPDATE ON economy.inference
    FOR EACH ROW WHEN (OLD.resolved_at IS NOT NULL) EXECUTE FUNCTION economy.reject_history_edit();

CREATE UNIQUE INDEX inference_command ON economy.inference (book_id, account_id, command_hash) WHERE command_hash IS NOT NULL;
CREATE UNIQUE INDEX inference_evidence ON economy.inference (book_id, evidence_id) WHERE evidence_id IS NOT NULL;
CREATE INDEX inference_history ON economy.inference (book_id, account_id, reserved_at DESC, quote_id DESC) WHERE reserved_at IS NOT NULL;
CREATE INDEX inference_review_queue ON economy.inference (book_id, review_at, quote_id) WHERE status IN ('reserved', 'uncertain');
CREATE INDEX inference_expiry ON economy.inference (book_id, expires_at, quote_id) WHERE status = 'quoted';

CREATE TABLE economy.inference_daily (
    book_id text NOT NULL,
    account_id uuid NOT NULL,
    asset_id text NOT NULL,
    reserved_day date NOT NULL,
    committed bigint NOT NULL CHECK (committed >= 0),
    PRIMARY KEY (book_id, account_id, asset_id, reserved_day),
    FOREIGN KEY (book_id, asset_id) REFERENCES economy.asset (book_id, asset_id)
);

-- migrate:down
DROP TABLE economy.inference_daily;
DROP TABLE economy.inference;
DROP TABLE economy.inference_price;
