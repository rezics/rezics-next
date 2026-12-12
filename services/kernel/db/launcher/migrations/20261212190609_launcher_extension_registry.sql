-- migrate:up
ALTER TABLE launcher.package
    DROP CONSTRAINT package_kind_check,
    ADD CONSTRAINT package_kind_check CHECK (kind IN ('overlay-panel', 'minecraft-mod', 'native-game', 'workbench-extension')),
    ADD COLUMN repository text,
    ADD COLUMN repository_id bigint,
    ADD CONSTRAINT package_repository_check CHECK (
        (kind = 'workbench-extension') = (repository IS NOT NULL AND repository_id IS NOT NULL)
    );

CREATE TABLE launcher.publisher (
    route integer NOT NULL DEFAULT 0 CHECK (route = 0),
    namespace text PRIMARY KEY,
    account_id uuid,
    publisher text NOT NULL,
    public_key text NOT NULL
);

CREATE INDEX publisher_by_owner ON launcher.publisher (account_id, route, namespace);

-- An author can replace their own pending submission. Only approval reserves the namespace.
CREATE TABLE launcher.submission (
    route integer NOT NULL DEFAULT 0 CHECK (route = 0),
    account_id uuid NOT NULL,
    package_id text NOT NULL,
    digest text NOT NULL,
    submitted_at timestamptz NOT NULL,
    PRIMARY KEY (account_id, package_id)
);

CREATE INDEX submission_expiration ON launcher.submission (submitted_at, account_id, package_id);

ALTER TABLE launcher.release
    ADD COLUMN extension jsonb,
    ADD COLUMN revoked_at timestamptz,
    ADD COLUMN reason text,
    ADD CONSTRAINT release_extension_check CHECK (
        (compatibility->>'kind' = 'workbench-extension') = (extension IS NOT NULL)
        AND (revoked_at IS NULL) = (reason IS NULL)
        AND (extension IS NOT NULL OR revoked_at IS NULL)
    );

DROP INDEX launcher.release_visible;
CREATE INDEX release_visible ON launcher.release (package_id, published_at DESC, id DESC)
    WHERE withdrawn_at IS NULL AND revoked_at IS NULL;
CREATE INDEX extension_history ON launcher.release (package_id, published_at DESC, id DESC)
    WHERE extension IS NOT NULL;

CREATE TABLE launcher.report (
    route integer NOT NULL DEFAULT 0 CHECK (route = 0),
    id uuid PRIMARY KEY,
    package_id text COLLATE "C" NOT NULL,
    release_id text COLLATE "C" NOT NULL,
    reporter uuid NOT NULL,
    reason text NOT NULL,
    created_at timestamptz NOT NULL,
    resolved_at timestamptz,
    decision text CHECK (decision IN ('dismissed', 'withdrawn', 'revoked')),
    FOREIGN KEY (package_id, release_id) REFERENCES launcher.release (package_id, id),
    UNIQUE (reporter, package_id, release_id)
);
CREATE INDEX report_by_owner ON launcher.report (reporter, route, id);
CREATE INDEX report_queue ON launcher.report (id) WHERE resolved_at IS NULL;

-- migrate:down
DROP TABLE launcher.report;
DROP INDEX launcher.extension_history;
DROP INDEX launcher.release_visible;
CREATE INDEX release_visible ON launcher.release (package_id, published_at DESC, id DESC)
    WHERE withdrawn_at IS NULL;
ALTER TABLE launcher.release DROP COLUMN extension, DROP COLUMN revoked_at, DROP COLUMN reason;
DROP TABLE launcher.submission;
DROP TABLE launcher.publisher;
ALTER TABLE launcher.package
    DROP COLUMN repository, DROP COLUMN repository_id,
    DROP CONSTRAINT package_kind_check,
    ADD CONSTRAINT package_kind_check CHECK (kind IN ('overlay-panel', 'minecraft-mod', 'native-game'));
