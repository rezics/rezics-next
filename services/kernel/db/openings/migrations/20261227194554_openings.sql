-- migrate:up
CREATE SCHEMA openings;

-- One scheduling domain. A participant cannot be committed by two venues for
-- overlapping intervals, even when the two organizers book concurrently.
CREATE TABLE openings.venue (
    route integer NOT NULL DEFAULT 0 CHECK (route = 0),
    id uuid NOT NULL,
    owner_id uuid,
    version integer NOT NULL DEFAULT 1 CHECK (version > 0),
    listed boolean NOT NULL,
    retired boolean NOT NULL DEFAULT false,
    definition jsonb NOT NULL,
    current_round jsonb,
    evaluate_at bigint,
    PRIMARY KEY (route, id)
);
CREATE INDEX venue_due ON openings.venue (route, evaluate_at, id)
    WHERE evaluate_at IS NOT NULL AND owner_id IS NOT NULL AND NOT retired;
CREATE INDEX venue_owner ON openings.venue (owner_id, route, id);
CREATE INDEX venue_directory ON openings.venue (route, id) WHERE listed AND NOT retired AND owner_id IS NOT NULL;

-- Index the listed venue once per distinct Subject, independently of the
-- number of projects or dates that point to it.
CREATE TABLE openings.subject (
    route integer NOT NULL DEFAULT 0 CHECK (route = 0),
    venue_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    PRIMARY KEY (route, venue_id, subject_id),
    FOREIGN KEY (route, venue_id) REFERENCES openings.venue (route, id)
);
CREATE INDEX subject_directory ON openings.subject (route, subject_id, venue_id);

-- Only live requests occupy the 2,000 participant cohort, including the
-- reversible hold on a booked seat. A completed participant retains a
-- directory key to their own receipts, without their old preferences.
CREATE TABLE openings.intent (
    route integer NOT NULL DEFAULT 0 CHECK (route = 0),
    venue_id uuid NOT NULL,
    host_id uuid NOT NULL,
    account_id uuid NOT NULL,
    member boolean NOT NULL DEFAULT true,
    intent_id uuid,
    preferences jsonb,
    submitted_at bigint,
    excluded bigint[] NOT NULL DEFAULT '{}' CHECK (cardinality(excluded) <= 16),
    available uuid[] CHECK (cardinality(available) <= 16),
    invited uuid,
    accepted boolean,
    booking uuid,
    PRIMARY KEY (route, venue_id, account_id),
    FOREIGN KEY (route, venue_id) REFERENCES openings.venue (route, id),
    CHECK ((intent_id IS NULL) = (preferences IS NULL) AND (intent_id IS NULL) = (submitted_at IS NULL)),
    CHECK (accepted IS NULL OR invited IS NOT NULL),
    CHECK (booking IS NULL OR intent_id IS NOT NULL)
);
CREATE INDEX intent_owner ON openings.intent (account_id, route, venue_id);
CREATE INDEX intent_host ON openings.intent (host_id, route, venue_id, account_id);
CREATE INDEX intent_member ON openings.intent (account_id,route,venue_id) WHERE member;

-- Scheduling terms remain private after withdrawal, expiry and completed bookings.
-- None of these historical rows can grant membership, supply a vote or book a seat.
CREATE TABLE openings.retained_intent (
    route integer NOT NULL CHECK (route=0),
    venue_id uuid NOT NULL,
    account_id uuid NOT NULL,
    host_id uuid NOT NULL,
    intent_id uuid NOT NULL,
    request jsonb NOT NULL,
    retained_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (route,venue_id,account_id,intent_id)
);
CREATE INDEX retained_intent_owner ON openings.retained_intent (account_id,route,venue_id,intent_id);
CREATE INDEX retained_intent_host ON openings.retained_intent (host_id,route,venue_id,account_id,intent_id);

CREATE FUNCTION openings.retain_closed_intent() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO openings.retained_intent (route,venue_id,account_id,host_id,intent_id,request)
    VALUES (OLD.route,OLD.venue_id,OLD.account_id,OLD.host_id,OLD.intent_id,to_jsonb(OLD));
    RETURN NEW;
END $$;
CREATE TRIGGER retain_closed_intent BEFORE UPDATE OF intent_id ON openings.intent
    FOR EACH ROW WHEN (OLD.intent_id IS NOT NULL AND NEW.intent_id IS NULL)
    EXECUTE FUNCTION openings.retain_closed_intent();

CREATE INDEX intent_pool ON openings.intent (route, venue_id, intent_id) WHERE intent_id IS NOT NULL;
CREATE INDEX intent_booking ON openings.intent (route, venue_id, booking) WHERE booking IS NOT NULL;

-- The snapshot is written once. Final disposition never changes agreed
-- supply, terms, counts, or prices, and never embeds any participant key.
CREATE TABLE openings.attempt (
    route integer NOT NULL DEFAULT 0 CHECK (route = 0),
    venue_id uuid NOT NULL,
    round_id uuid NOT NULL,
    status text NOT NULL CHECK (status IN ('released', 'booked', 'cancelled', 'fulfilled')),
    snapshot jsonb NOT NULL,
    slot int8range,
    resolved_at bigint,
    PRIMARY KEY (route, venue_id, round_id),
    FOREIGN KEY (route, venue_id) REFERENCES openings.venue (route, id),
    CHECK ((slot IS NULL) = (status = 'released')),
    CHECK ((resolved_at IS NOT NULL) = (status IN ('cancelled', 'fulfilled'))),
    EXCLUDE USING gist (venue_id WITH =, slot WITH &&) WHERE (status IN ('booked', 'fulfilled'))
);
CREATE INDEX pending_bookings ON openings.attempt (route, venue_id) WHERE status='booked';

-- An operator can publish multiple boards. The same physical venue or
-- shared resource cannot support two simultaneous operating plans.
CREATE TABLE openings.activation (
    route integer NOT NULL DEFAULT 0 CHECK (route = 0),
    venue_id uuid NOT NULL,
    round_id uuid NOT NULL,
    host_id uuid NOT NULL,
    resource text NOT NULL,
    slot int8range NOT NULL,
    PRIMARY KEY (route, venue_id, round_id, resource),
    FOREIGN KEY (route, venue_id, round_id) REFERENCES openings.attempt (route, venue_id, round_id),
    EXCLUDE USING gist (host_id WITH =, resource WITH =, slot WITH &&)
);
CREATE INDEX activation_host ON openings.activation (host_id, route, venue_id, round_id, resource);

CREATE TABLE openings.seat (
    route integer NOT NULL DEFAULT 0 CHECK (route = 0),
    venue_id uuid NOT NULL,
    round_id uuid NOT NULL,
    host_id uuid NOT NULL,
    account_id uuid NOT NULL,
    activity_id uuid NOT NULL,
    seats integer NOT NULL CHECK (seats > 0),
    unit_price bigint NOT NULL CHECK (unit_price BETWEEN 0 AND 1000000000),
    slot int8range NOT NULL,
    cancelled boolean NOT NULL DEFAULT false,
    PRIMARY KEY (route, venue_id, round_id, account_id),
    FOREIGN KEY (route, venue_id, round_id) REFERENCES openings.attempt (route, venue_id, round_id),
    EXCLUDE USING gist (account_id WITH =, slot WITH &&) WHERE (NOT cancelled)
);
CREATE INDEX seat_owner ON openings.seat (account_id, route, venue_id, round_id);
CREATE INDEX seat_host ON openings.seat (host_id, route, venue_id, round_id, account_id);

-- migrate:down
DROP TRIGGER retain_closed_intent ON openings.intent;
DROP FUNCTION openings.retain_closed_intent();
DROP TABLE openings.retained_intent,openings.seat, openings.activation, openings.attempt, openings.intent, openings.subject, openings.venue;
DROP SCHEMA openings;
