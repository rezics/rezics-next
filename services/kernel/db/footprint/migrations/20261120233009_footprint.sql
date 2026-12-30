-- migrate:up
CREATE SCHEMA footprint;

CREATE TABLE footprint.entry (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    id uuid NOT NULL,
    target_id uuid NOT NULL,
    deletion_id uuid,
    device_id uuid,
    software_id uuid,
    platform_id uuid,
    progress_session_id uuid,
    started_at timestamptz(3),
    ended_at timestamptz(3),
    reported_day date,
    duration_seconds integer CHECK (duration_seconds BETWEEN 0 AND 2678400),
    measurement text NOT NULL CHECK (measurement IN ('reported', 'process_elapsed')),
    origin_id uuid,
    revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
    recorded_at timestamptz(3) NOT NULL,
    PRIMARY KEY (route, account_id, id),
    UNIQUE (route, account_id, origin_id),
    CHECK (route = get_byte(uuid_send(account_id), 10) * 256 + get_byte(uuid_send(account_id), 11)),
    CHECK (route = get_byte(uuid_send(id), 10) * 256 + get_byte(uuid_send(id), 11)),
    CHECK ((started_at IS NULL) = (ended_at IS NULL)),
    CHECK (started_at IS NULL OR (ended_at > started_at AND reported_day IS NULL)),
    CHECK (started_at IS NULL OR duration_seconds IS NULL OR
           duration_seconds <= EXTRACT(epoch FROM ended_at - started_at)),
    CHECK (started_at IS NOT NULL OR reported_day IS NOT NULL OR duration_seconds IS NOT NULL),
    CHECK ((measurement = 'process_elapsed') = (origin_id IS NOT NULL)),
    CHECK (measurement <> 'process_elapsed' OR (started_at IS NOT NULL AND duration_seconds IS NOT NULL))
);

-- The 32 subsets of the four Subject roles and optional progress anchor bound a write's projection work.
-- An empty segment represents an unconstrained role.
CREATE TABLE footprint.timeline (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    scope text COLLATE "C" NOT NULL,
    sort_at timestamptz(3) NOT NULL,
    id uuid NOT NULL,
    PRIMARY KEY (route, account_id, scope, sort_at, id),
    FOREIGN KEY (route, account_id, id) REFERENCES footprint.entry ON DELETE CASCADE
);
CREATE INDEX footprint_timeline_entry ON footprint.timeline (route, account_id, id);

CREATE TABLE footprint.total (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    scope text COLLATE "C" NOT NULL,
    bucket_day date NOT NULL,
    measurement text NOT NULL,
    entry_count bigint NOT NULL CHECK (entry_count >= 0),
    measured_count bigint NOT NULL CHECK (measured_count BETWEEN 0 AND entry_count),
    duration_seconds bigint NOT NULL CHECK (duration_seconds >= 0),
    PRIMARY KEY (route, account_id, scope, bucket_day, measurement)
);

CREATE FUNCTION footprint.scopes(target uuid, device uuid, software uuid, platform uuid, progress_session uuid)
RETURNS SETOF text LANGUAGE sql IMMUTABLE AS $$
    SELECT DISTINCT concat_ws('/',
        CASE WHEN mask & 1 <> 0 THEN COALESCE(target::text, '') ELSE '' END,
        CASE WHEN mask & 2 <> 0 THEN COALESCE(device::text, '') ELSE '' END,
        CASE WHEN mask & 4 <> 0 THEN COALESCE(software::text, '') ELSE '' END,
        CASE WHEN mask & 8 <> 0 THEN COALESCE(platform::text, '') ELSE '' END,
        CASE WHEN mask & 16 <> 0 THEN COALESCE(progress_session::text, '') ELSE '' END)
    FROM generate_series(0, 31) AS mask
    ORDER BY 1
$$;

-- Each record updates its all-time bucket and its reported UTC start day, if known.
CREATE FUNCTION footprint.buckets(started_at timestamptz, reported_day date)
RETURNS SETOF date LANGUAGE sql IMMUTABLE AS $$
    SELECT '-infinity'::date
    UNION ALL
    SELECT COALESCE(reported_day, (started_at AT TIME ZONE 'UTC')::date)
    WHERE started_at IS NOT NULL OR reported_day IS NOT NULL
$$;

CREATE FUNCTION footprint.project_entry() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    -- Serialize projection updates per owner. A total can be deleted when its last entry leaves.
    IF TG_OP <> 'INSERT' AND OLD.deletion_id IS NULL THEN
        DELETE FROM footprint.timeline WHERE route = OLD.route AND account_id = OLD.account_id AND id = OLD.id;
        UPDATE footprint.total AS total
        SET entry_count = entry_count - 1,
            measured_count = measured_count - (OLD.duration_seconds IS NOT NULL)::integer,
            duration_seconds = total.duration_seconds - COALESCE(OLD.duration_seconds, 0)
        WHERE total.route = OLD.route AND total.account_id = OLD.account_id
          AND total.measurement = OLD.measurement
          AND total.bucket_day IN (SELECT footprint.buckets(OLD.started_at, OLD.reported_day))
          AND total.scope IN (SELECT footprint.scopes(OLD.target_id, OLD.device_id, OLD.software_id, OLD.platform_id, OLD.progress_session_id));
        DELETE FROM footprint.total WHERE route = OLD.route AND account_id = OLD.account_id AND entry_count = 0
          AND measurement = OLD.measurement
          AND bucket_day IN (SELECT footprint.buckets(OLD.started_at, OLD.reported_day))
          AND scope IN (SELECT footprint.scopes(OLD.target_id, OLD.device_id, OLD.software_id, OLD.platform_id, OLD.progress_session_id));
    END IF;
    IF TG_OP <> 'DELETE' AND NEW.deletion_id IS NULL THEN
        INSERT INTO footprint.timeline (route, account_id, scope, sort_at, id)
        SELECT NEW.route, NEW.account_id, scope,
               COALESCE(NEW.started_at, NEW.reported_day::timestamp AT TIME ZONE 'UTC', '-infinity'::timestamptz),
               NEW.id
        FROM footprint.scopes(NEW.target_id, NEW.device_id, NEW.software_id, NEW.platform_id, NEW.progress_session_id) AS scope;

        INSERT INTO footprint.total AS total
            (route, account_id, scope, bucket_day, measurement, entry_count, measured_count, duration_seconds)
        SELECT NEW.route, NEW.account_id, scope, bucket_day, NEW.measurement, 1,
               (NEW.duration_seconds IS NOT NULL)::integer, COALESCE(NEW.duration_seconds, 0)
        FROM footprint.scopes(NEW.target_id, NEW.device_id, NEW.software_id, NEW.platform_id, NEW.progress_session_id) AS scope
        CROSS JOIN footprint.buckets(NEW.started_at, NEW.reported_day) AS bucket_day
        ON CONFLICT (route, account_id, scope, bucket_day, measurement) DO UPDATE
        SET entry_count = total.entry_count + 1,
            measured_count = total.measured_count + excluded.measured_count,
            duration_seconds = total.duration_seconds + excluded.duration_seconds;
    END IF;
    RETURN NULL;
END
$$;

CREATE TRIGGER footprint_project_entry
AFTER INSERT OR UPDATE OR DELETE ON footprint.entry
FOR EACH ROW EXECUTE FUNCTION footprint.project_entry();

CREATE TABLE footprint.provider_total (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    id uuid NOT NULL,
    target_id uuid NOT NULL,
    deletion_id uuid,
    provider text NOT NULL CHECK (provider IN ('steam', 'xbox', 'playstation', 'epic')),
    source_account text COLLATE "C" NOT NULL CHECK (octet_length(source_account) BETWEEN 1 AND 128),
    external_title text COLLATE "C" NOT NULL CHECK (octet_length(external_title) BETWEEN 1 AND 128),
    "window" text NOT NULL CHECK ("window" IN ('lifetime', 'recent_two_weeks')),
    observed_at timestamptz(3) NOT NULL,
    duration_seconds bigint NOT NULL CHECK (duration_seconds BETWEEN 0 AND 31557600000),
    PRIMARY KEY (route, account_id, id),
    CHECK (route = get_byte(uuid_send(account_id), 10) * 256 + get_byte(uuid_send(account_id), 11)),
    CHECK (route = get_byte(uuid_send(id), 10) * 256 + get_byte(uuid_send(id), 11))
);
CREATE UNIQUE INDEX footprint_provider_live ON footprint.provider_total
  (route, account_id, provider, source_account, external_title, "window") WHERE deletion_id IS NULL;
CREATE INDEX footprint_provider_target ON footprint.provider_total
  (route, account_id, target_id, id) WHERE deletion_id IS NULL;

-- migrate:down
DROP SCHEMA footprint CASCADE;
