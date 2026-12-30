-- migrate:up
CREATE SCHEMA application_data;

CREATE TABLE application_data.namespace (
    route integer NOT NULL CHECK (route BETWEEN 0 AND 65535),
    account_id uuid NOT NULL,
    app text COLLATE "C" NOT NULL,
    generation integer NOT NULL DEFAULT 0 CHECK (generation >= 0),
    change_no bigint NOT NULL DEFAULT 0 CHECK (change_no BETWEEN 0 AND 9007199254740991),
    record_count integer NOT NULL DEFAULT 0 CHECK (record_count BETWEEN 0 AND 4096),
    used_bytes integer NOT NULL DEFAULT 0 CHECK (used_bytes BETWEEN 0 AND 8388608),
    PRIMARY KEY (route, account_id, app)
);

CREATE TABLE application_data.record (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    app text COLLATE "C" NOT NULL,
    kind text COLLATE "C" NOT NULL,
    record_id text COLLATE "C" NOT NULL,
    revision integer NOT NULL CHECK (revision > 0),
    change_no bigint NOT NULL CHECK (change_no BETWEEN 1 AND 9007199254740991),
    value jsonb,
    bytes integer NOT NULL CHECK (bytes BETWEEN 0 AND 196608),
    CHECK ((value IS NULL AND bytes = 0) OR (value IS NOT NULL AND jsonb_typeof(value) = 'object' AND bytes > 0)),
    row_id uuid DEFAULT gen_random_uuid() NOT NULL,
    deletion_id uuid,
    -- Distinguish a new tombstone after a namespace reset from the exact
    -- absence that replaced an archived value at the same revision.
    tombstone_id uuid CHECK (tombstone_id IS NULL OR value IS NULL),
    -- Terminal account closure cascades through bounded active namespaces only.
    -- Retained generations are drained by key in the terminal participant.
    active_app text COLLATE "C" GENERATED ALWAYS AS (CASE WHEN deletion_id IS NULL THEN app END) STORED,
    PRIMARY KEY (route, account_id, row_id),
    FOREIGN KEY (route, account_id, active_app) REFERENCES application_data.namespace ON DELETE CASCADE
);
CREATE UNIQUE INDEX record_active ON application_data.record (route,account_id,app,kind,record_id)
WHERE deletion_id IS NULL;
CREATE UNIQUE INDEX record_change ON application_data.record (route,account_id,app,change_no)
WHERE deletion_id IS NULL;
CREATE INDEX record_namespace ON application_data.record (route,account_id,active_app);
CREATE UNIQUE INDEX record_retained ON application_data.record (route,account_id,app,deletion_id,kind,record_id)
WHERE deletion_id IS NOT NULL;

-- migrate:down
DROP TABLE application_data.record;
DROP TABLE application_data.namespace;
DROP SCHEMA application_data;
