-- migrate:up
CREATE TABLE economy.auction (
    book_id text NOT NULL CHECK (starts_with(book_id, 'test:')),
    item_home_id text NOT NULL,
    auction_id text NOT NULL,
    item_id text NOT NULL,
    generation bigint NOT NULL CHECK (generation > 0),
    seller_id uuid NOT NULL,
    asset_id text NOT NULL,
    scale smallint NOT NULL CHECK (scale BETWEEN 0 AND 18),
    opening_amount bigint NOT NULL CHECK (opening_amount > 0),
    closes_at bigint NOT NULL CHECK (closes_at > 0),
    fee_policy_version bigint NOT NULL CHECK (fee_policy_version > 0),
    fee_bps bigint NOT NULL CHECK (fee_bps BETWEEN 0 AND 10000),
    fee_account_id uuid NOT NULL CHECK (fee_account_id <> seller_id),
    accepted_sequence bigint NOT NULL DEFAULT 0 CHECK (accepted_sequence >= 0),
    state text NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'awarded', 'no_sale', 'cancelled')),
    decided_at bigint,
    winning_bid_id text,
    refunds_pending boolean NOT NULL DEFAULT false,
    custody_pending boolean NOT NULL DEFAULT false,
    custody_receipt uuid,
    PRIMARY KEY (book_id, item_home_id, auction_id),
    FOREIGN KEY (book_id, asset_id) REFERENCES economy.asset (book_id, asset_id),
    CHECK ((state = 'open') = (decided_at IS NULL)),
    CHECK ((state = 'awarded') = (winning_bid_id IS NOT NULL)),
    CHECK (state <> 'cancelled' OR accepted_sequence = 0),
    CHECK (state IN ('awarded', 'no_sale') OR NOT refunds_pending),
    CHECK (state IN ('no_sale', 'cancelled') OR (NOT custody_pending AND custody_receipt IS NULL)),
    CHECK (NOT custody_pending OR custody_receipt IS NULL)
);

CREATE TABLE economy.auction_bid (
    book_id text NOT NULL,
    item_home_id text NOT NULL,
    auction_id text NOT NULL,
    bid_id text NOT NULL,
    bidder_id uuid NOT NULL,
    amount bigint NOT NULL CHECK (amount > 0),
    accepted_sequence bigint NOT NULL CHECK (accepted_sequence > 0),
    closes_at bigint NOT NULL CHECK (closes_at > 0),
    state text NOT NULL DEFAULT 'active' CHECK (state IN ('active', 'replaced', 'won', 'refunded')),
    PRIMARY KEY (book_id, item_home_id, auction_id, bid_id),
    UNIQUE (book_id, item_home_id, auction_id, accepted_sequence),
    FOREIGN KEY (book_id, item_home_id, auction_id) REFERENCES economy.auction (book_id, item_home_id, auction_id)
);

ALTER TABLE economy.auction ADD CONSTRAINT auction_winning_bid_fkey
    FOREIGN KEY (book_id, item_home_id, auction_id, winning_bid_id)
        REFERENCES economy.auction_bid (book_id, item_home_id, auction_id, bid_id);

CREATE TABLE economy.auction_command (
    book_id text NOT NULL,
    item_home_id text NOT NULL,
    actor_id uuid NOT NULL,
    kind text NOT NULL CHECK (kind IN ('create', 'bid', 'cancel')),
    operation_id text NOT NULL,
    digest text NOT NULL CHECK (length(digest) = 64),
    auction_id text NOT NULL,
    bid_id text,
    PRIMARY KEY (book_id, item_home_id, actor_id, kind, operation_id),
    FOREIGN KEY (book_id, item_home_id, auction_id) REFERENCES economy.auction (book_id, item_home_id, auction_id),
    FOREIGN KEY (book_id, item_home_id, auction_id, bid_id)
        REFERENCES economy.auction_bid (book_id, item_home_id, auction_id, bid_id),
    CHECK ((kind = 'bid') = (bid_id IS NOT NULL))
);

CREATE TRIGGER auction_command_immutable BEFORE UPDATE OR DELETE ON economy.auction_command
    FOR EACH ROW EXECUTE FUNCTION economy.reject_history_edit();

CREATE INDEX auction_open_due ON economy.auction (book_id, item_home_id, closes_at, auction_id) WHERE state = 'open';
CREATE INDEX auction_seller_page ON economy.auction (book_id, item_home_id, seller_id, closes_at, auction_id);
CREATE INDEX auction_effects_ready ON economy.auction (book_id, item_home_id, decided_at, auction_id)
    WHERE refunds_pending OR custody_pending;
CREATE UNIQUE INDEX auction_bid_one_latest ON economy.auction_bid (book_id, item_home_id, auction_id, bidder_id)
    WHERE state <> 'replaced';
CREATE INDEX auction_bid_participant_page ON economy.auction_bid (book_id, item_home_id, bidder_id, closes_at, auction_id)
    WHERE state <> 'replaced';
CREATE INDEX auction_bid_rank ON economy.auction_bid (book_id, item_home_id, auction_id, (-amount), accepted_sequence)
    WHERE state = 'active';
CREATE INDEX auction_bid_refund ON economy.auction_bid (book_id, item_home_id, auction_id, accepted_sequence)
    WHERE state = 'active';

-- migrate:down
-- Forward only: auctions preserve accepted bids, close outcomes and authenticated owner work.
