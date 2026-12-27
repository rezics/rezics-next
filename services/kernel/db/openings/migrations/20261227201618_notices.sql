-- migrate:up
-- A fresh invitation must not displace a cancellation or a host's review.
-- Keep only delivery keys. Labels and access come from the live record or
-- the exact historical attempt at read time.
CREATE TABLE openings.notice (
    route integer NOT NULL DEFAULT 0 CHECK (route = 0),
    venue_id uuid NOT NULL,
    host_id uuid NOT NULL,
    account_id uuid NOT NULL,
    slot text NOT NULL,
    round_id uuid NOT NULL,
    notice_id uuid NOT NULL,
    kind text NOT NULL,
    created_at bigint NOT NULL,
    PRIMARY KEY (route, venue_id, account_id, slot),
    FOREIGN KEY (route, venue_id) REFERENCES openings.venue (route, id),
    CHECK ((slot = 'participant' AND kind IN ('poll', 'confirm', 'released'))
        OR (slot = 'booking' AND kind IN ('booked', 'cancelled', 'fulfilled'))
        OR (slot = 'host' AND kind = 'ready' AND account_id = host_id))
);
CREATE UNIQUE INDEX notice_inbox ON openings.notice (route, account_id, notice_id);
CREATE INDEX notice_prompts ON openings.notice (route, venue_id, round_id)
    WHERE kind IN ('poll', 'confirm', 'ready');
CREATE INDEX notice_recipient ON openings.notice (account_id, route, venue_id, slot);
CREATE INDEX notice_host ON openings.notice (host_id, route, venue_id, account_id, slot);

-- migrate:down
DROP TABLE openings.notice;
