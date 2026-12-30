-- migrate:up
-- Private targets survive an empty directory. The account is also the erasure key.
CREATE TABLE openings.standing (
    route integer NOT NULL DEFAULT 0 CHECK (route = 0),
    account_id uuid NOT NULL,
    id uuid NOT NULL,
    deleted_at timestamptz,
    revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
    subject_id uuid NOT NULL,
    region_key text COLLATE "C" NOT NULL,
    version_key text COLLATE "C" NOT NULL,
    preferences jsonb NOT NULL,
    PRIMARY KEY (route, account_id, id)
);
CREATE UNIQUE INDEX standing_target ON openings.standing
    (route, account_id, subject_id, region_key, version_key) WHERE deleted_at IS NULL;
CREATE INDEX standing_active ON openings.standing (route,account_id,id) WHERE deleted_at IS NULL;

-- One venue can offer the same format in multiple rooms. Index that venue once
-- per distinct target and expand rooms and windows only after seeking a page.
CREATE TABLE openings.standing_offer (
    route integer NOT NULL DEFAULT 0 CHECK (route = 0),
    venue_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    region_key text COLLATE "C" NOT NULL,
    version_key text COLLATE "C" NOT NULL,
    PRIMARY KEY (route, venue_id, subject_id, region_key, version_key),
    FOREIGN KEY (route, venue_id) REFERENCES openings.venue (route, id)
);
CREATE INDEX standing_offer_directory
    ON openings.standing_offer (route, subject_id, region_key, version_key, venue_id);

-- migrate:down
DROP TABLE openings.standing_offer, openings.standing;
