-- migrate:up
CREATE SCHEMA launcher;

CREATE TABLE launcher.package (
    id text NOT NULL COLLATE pg_catalog."C",
    kind text NOT NULL,
    publisher text NOT NULL,
    title text NOT NULL,
    title_key text NOT NULL COLLATE pg_catalog."C",
    summary text NOT NULL,
    subject_id uuid,
    live_count bigint NOT NULL,
    repository text,
    repository_id bigint,
    CONSTRAINT package_kind_check CHECK ((kind = ANY (ARRAY['overlay-panel'::text, 'minecraft-mod'::text, 'native-game'::text, 'workbench-extension'::text]))),
    CONSTRAINT package_live_count_check CHECK ((live_count >= 0)),
    CONSTRAINT package_repository_check CHECK (((kind = 'workbench-extension'::text) = ((repository IS NOT NULL) AND (repository_id IS NOT NULL)))),
    CONSTRAINT package_pkey PRIMARY KEY (id)
);

CREATE TABLE launcher.publisher (
    route integer DEFAULT 0 NOT NULL,
    namespace text NOT NULL,
    account_id uuid,
    publisher text NOT NULL,
    public_key text NOT NULL,
    CONSTRAINT publisher_route_check CHECK ((route = 0)),
    CONSTRAINT publisher_pkey PRIMARY KEY (namespace)
);

CREATE TABLE launcher.release (
    package_id text NOT NULL COLLATE pg_catalog."C",
    id text NOT NULL COLLATE pg_catalog."C",
    version text NOT NULL,
    compatibility jsonb NOT NULL,
    artifact_url text,
    artifact_size bigint,
    artifact_sha256 text,
    requirements jsonb NOT NULL,
    published_at timestamp(3) with time zone NOT NULL,
    withdrawn_at timestamp with time zone,
    provenance jsonb,
    artifacts jsonb,
    extension jsonb,
    revoked_at timestamp with time zone,
    reason text,
    artifact_mirrors jsonb,
    channel text CHECK (channel IS NULL OR (channel IN ('stable','preview','test') AND artifacts IS NOT NULL)),
    changes text CHECK (artifacts IS NOT NULL OR changes IS NULL),
    CONSTRAINT release_artifact_kind_check CHECK (
CASE (compatibility ->> 'kind'::text)
    WHEN 'native-game'::text THEN ((artifact_url IS NULL) AND (artifact_size IS NULL) AND (artifact_sha256 IS NULL) AND (provenance IS NOT NULL) AND (jsonb_typeof(provenance) = 'object'::text) AND
    CASE jsonb_typeof(artifacts)
        WHEN 'array'::text THEN (jsonb_array_length(artifacts) BETWEEN 1 AND 4)
        ELSE false
    END AND (requirements = '[]'::jsonb))
    ELSE ((artifact_url IS NOT NULL) AND (artifact_size IS NOT NULL) AND (artifact_sha256 IS NOT NULL) AND (provenance IS NULL) AND (artifacts IS NULL))
END),
    CONSTRAINT release_artifact_mirrors_check CHECK (((artifact_mirrors IS NULL) OR ((artifact_url IS NOT NULL) AND (extension IS NULL) AND (jsonb_typeof(artifact_mirrors) = 'array'::text) AND (jsonb_array_length(artifact_mirrors) BETWEEN 1 AND 4)))),
    CONSTRAINT release_artifact_sha256_check CHECK ((artifact_sha256 ~ '^[a-f0-9]{64}$'::text)),
    CONSTRAINT release_artifact_size_check CHECK ((artifact_size BETWEEN 1 AND '2147483648'::bigint)),
    CONSTRAINT release_extension_check CHECK (((((compatibility ->> 'kind'::text) = 'workbench-extension'::text) = (extension IS NOT NULL)) AND ((revoked_at IS NULL) = (reason IS NULL)) AND ((extension IS NOT NULL) OR (revoked_at IS NULL)))),
    CONSTRAINT release_pkey PRIMARY KEY (package_id, id)
);

CREATE TABLE launcher.report (
    route integer DEFAULT 0 NOT NULL,
    id uuid NOT NULL,
    package_id text NOT NULL COLLATE pg_catalog."C",
    release_id text NOT NULL COLLATE pg_catalog."C",
    reporter uuid NOT NULL,
    reason text NOT NULL,
    created_at timestamp with time zone NOT NULL,
    resolved_at timestamp with time zone,
    decision text,
    CONSTRAINT report_decision_check CHECK ((decision = ANY (ARRAY['dismissed'::text, 'withdrawn'::text, 'revoked'::text]))),
    CONSTRAINT report_route_check CHECK ((route = 0)),
    CONSTRAINT report_pkey PRIMARY KEY (id),
    CONSTRAINT report_reporter_package_id_release_id_key UNIQUE (reporter, package_id, release_id)
);

CREATE TABLE launcher.submission (
    route integer DEFAULT 0 NOT NULL,
    account_id uuid NOT NULL,
    package_id text NOT NULL,
    digest text NOT NULL,
    submitted_at timestamp with time zone NOT NULL,
    CONSTRAINT submission_route_check CHECK ((route = 0)),
    CONSTRAINT submission_pkey PRIMARY KEY (account_id, package_id)
);

CREATE TABLE launcher.game_metric_claim (
    claim text PRIMARY KEY,
    day date NOT NULL
);

CREATE TABLE launcher.game_metric_count (
    subject_id uuid NOT NULL,
    package_id text NOT NULL COLLATE pg_catalog."C",
    release_id text NOT NULL COLLATE pg_catalog."C",
    platform text NOT NULL,
    arch text NOT NULL,
    day date NOT NULL,
    stage text NOT NULL,
    bucket integer NOT NULL CHECK (bucket BETWEEN 0 AND 31),
    accounts bigint NOT NULL CHECK (accounts > 0),
    PRIMARY KEY (subject_id, package_id, release_id, platform, arch, day, stage, bucket),
    FOREIGN KEY (package_id, release_id) REFERENCES launcher.release(package_id, id)
);

CREATE TABLE launcher.game_channel (
    package_id text NOT NULL COLLATE pg_catalog."C",
    channel text NOT NULL CHECK (channel IN ('stable','preview','test')),
    revision integer NOT NULL CHECK (revision > 0),
    release_id text NOT NULL COLLATE pg_catalog."C",
    compatibility_notes text NOT NULL,
    previous_release_id text COLLATE pg_catalog."C",
    previous_notes text,
    rollout integer NOT NULL CHECK (rollout BETWEEN 1 AND 100),
    paused boolean NOT NULL,
    changed_at timestamptz NOT NULL,
    PRIMARY KEY (package_id, channel, revision),
    FOREIGN KEY (package_id, release_id) REFERENCES launcher.release(package_id, id),
    FOREIGN KEY (package_id, previous_release_id) REFERENCES launcher.release(package_id, id),
    CHECK ((previous_release_id IS NULL) = (previous_notes IS NULL))
);

CREATE TABLE launcher.studio_member (
    route integer DEFAULT 0 NOT NULL CHECK (route = 0),
    account_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    publisher text NOT NULL,
    role text NOT NULL CHECK (role IN ('submitter','analyst','producer')),
    PRIMARY KEY (account_id, subject_id)
);

CREATE TABLE launcher.game_review (
    id uuid PRIMARY KEY,
    package_id text NOT NULL COLLATE pg_catalog."C",
    release_id text NOT NULL COLLATE pg_catalog."C",
    decision text NOT NULL CHECK (decision IN ('approved','bound','curated')),
    subject_id uuid,
    previous_subject_id uuid,
    reviewed_at timestamptz NOT NULL,
    FOREIGN KEY (package_id, release_id) REFERENCES launcher.release(package_id, id)
);

-- Indexes
CREATE INDEX game_claim_expiry ON launcher.game_metric_claim (day, claim);
CREATE INDEX game_review_history ON launcher.game_review (package_id, release_id, reviewed_at DESC, id DESC);
CREATE INDEX studio_by_owner ON launcher.studio_member (account_id, route, subject_id);

CREATE INDEX extension_history ON launcher.release (package_id, published_at DESC, id DESC) WHERE (extension IS NOT NULL);

CREATE INDEX package_kind_visible ON launcher.package (kind, id) WHERE (live_count > 0);

CREATE INDEX package_subject_visible ON launcher.package (subject_id, id) WHERE live_count > 0 AND kind = 'native-game';
CREATE INDEX package_title_visible ON launcher.package (kind, title_key, id) WHERE (live_count > 0);

CREATE INDEX publisher_by_owner ON launcher.publisher (account_id, route, namespace);

CREATE UNIQUE INDEX release_addon_version ON launcher.release (package_id, version) WHERE artifacts IS NULL;
CREATE INDEX release_visible ON launcher.release (package_id, published_at DESC, id DESC) WHERE ((withdrawn_at IS NULL) AND (revoked_at IS NULL));

CREATE INDEX report_by_owner ON launcher.report (reporter, route, id);

CREATE INDEX report_queue ON launcher.report (id) WHERE (resolved_at IS NULL);

CREATE INDEX submission_expiration ON launcher.submission (submitted_at, account_id, package_id);

-- Foreign keys
ALTER TABLE launcher.release
    ADD CONSTRAINT release_package_id_fkey
    FOREIGN KEY (package_id)
    REFERENCES launcher.package(id);

ALTER TABLE launcher.report
    ADD CONSTRAINT report_package_id_release_id_fkey
    FOREIGN KEY (package_id, release_id)
    REFERENCES launcher.release(package_id, id);

-- migrate:down
DO $$ BEGIN
    RAISE EXCEPTION 'The initial database baseline cannot be rolled back';
END $$;
