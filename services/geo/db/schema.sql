CREATE SCHEMA IF NOT EXISTS geo;
CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA public;

CREATE TABLE IF NOT EXISTS geo.projection_state (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    generation bigint NOT NULL DEFAULT 0 CHECK (generation >= 0)
);

INSERT INTO geo.projection_state DEFAULT VALUES ON CONFLICT (singleton) DO NOTHING;

CREATE TABLE IF NOT EXISTS geo.projection_change (
    generation bigint PRIMARY KEY CHECK (generation > 0),
    subject_id uuid NOT NULL,
    kind text NOT NULL,
    previous_version_id uuid,
    version_id uuid,
    CHECK ((kind = 'selected' AND version_id IS NOT NULL) OR (kind = 'invalidated' AND version_id IS NULL))
);

CREATE TABLE IF NOT EXISTS geo.projection_fence (
    subject_id uuid PRIMARY KEY,
    revision bigint NOT NULL CHECK (revision > 0),
    fingerprint text NOT NULL CHECK (fingerprint ~ '^[0-9a-f]{64}$')
);

CREATE TABLE IF NOT EXISTS geo.version_fingerprint (
    subject_id uuid NOT NULL,
    version_id uuid NOT NULL,
    fingerprint text NOT NULL CHECK (fingerprint ~ '^[0-9a-f]{64}$'),
    PRIMARY KEY (subject_id, version_id)
);

CREATE TABLE IF NOT EXISTS geo.location (
    subject_id uuid PRIMARY KEY,
    version_id uuid NOT NULL,
    revision bigint NOT NULL CHECK (revision > 0),
    shape public.geometry(Geometry, 4326) NOT NULL,
    point public.geometry(Point, 4326) GENERATED ALWAYS AS (public.ST_PointOnSurface(shape)) STORED,
    accuracy_meters double precision CHECK (accuracy_meters >= 0 AND accuracy_meters < 'Infinity'::double precision),
    source_provider text NOT NULL,
    source_record_id text NOT NULL,
    source_revision text NOT NULL,
    observed_at timestamptz NOT NULL CHECK (isfinite(observed_at)),
    valid_from timestamptz CHECK (isfinite(valid_from)),
    valid_until timestamptz CHECK (isfinite(valid_until)),
    CHECK (valid_from < valid_until),
    CHECK (public.GeometryType(shape) IN ('POINT', 'MULTIPOINT', 'LINESTRING', 'MULTILINESTRING', 'POLYGON', 'MULTIPOLYGON')),
    FOREIGN KEY (subject_id, version_id) REFERENCES geo.version_fingerprint (subject_id, version_id)
);

CREATE INDEX IF NOT EXISTS geo_location_shape ON geo.location USING gist (shape);
CREATE INDEX IF NOT EXISTS geo_location_point ON geo.location USING gist (point);
CREATE INDEX IF NOT EXISTS geo_location_shape_geography ON geo.location USING gist ((shape::public.geography));
CREATE INDEX IF NOT EXISTS geo_location_valid_from ON geo.location (valid_from) WHERE valid_from IS NOT NULL;
CREATE INDEX IF NOT EXISTS geo_location_valid_until ON geo.location (valid_until) WHERE valid_until IS NOT NULL;

-- Index the actual polygon parts. An antimeridian MultiPolygon's combined box can span the entire world.
CREATE TABLE IF NOT EXISTS geo.location_part (
    subject_id uuid NOT NULL REFERENCES geo.location (subject_id) ON DELETE CASCADE,
    part_index integer NOT NULL CHECK (part_index > 0),
    shape public.geometry(Polygon, 4326) NOT NULL,
    PRIMARY KEY (subject_id, part_index)
);

CREATE INDEX IF NOT EXISTS geo_location_part_shape ON geo.location_part USING gist (shape);
