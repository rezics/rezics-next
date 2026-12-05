-- migrate:up
CREATE TABLE content.publication_frequency_shadow_group (
    route integer NOT NULL CHECK (route BETWEEN 0 AND 65535),
    board_id uuid NOT NULL,
    actor_key bytea NOT NULL CHECK (octet_length(actor_key) = 32),
    due_at timestamptz,
    settled_at timestamptz,
    gap_from timestamptz,
    gap_until timestamptz,
    blocked_until timestamptz,
    expires_at timestamptz NOT NULL,
    PRIMARY KEY (route, board_id, actor_key),
    CHECK ((gap_from IS NULL AND gap_until IS NULL) OR (gap_from IS NOT NULL AND gap_until IS NOT NULL AND gap_until > gap_from)),
    CHECK (blocked_until IS NULL OR due_at IS NULL)
);
CREATE INDEX publication_frequency_shadow_group_due_idx ON content.publication_frequency_shadow_group
    (due_at, route, board_id, actor_key) WHERE due_at IS NOT NULL AND blocked_until IS NULL;
CREATE INDEX publication_frequency_shadow_group_expiry_idx ON content.publication_frequency_shadow_group
    (expires_at, route, board_id, actor_key) WHERE due_at IS NULL;

CREATE TABLE content.publication_frequency_shadow_observation (
    route integer NOT NULL CHECK (route BETWEEN 0 AND 65535),
    board_id uuid NOT NULL,
    actor_key bytea NOT NULL CHECK (octet_length(actor_key) = 32),
    post_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    event_id uuid NOT NULL,
    source_epoch integer NOT NULL CHECK (source_epoch > 0),
    source_position bigint NOT NULL CHECK (source_position > 0),
    recorded_at timestamptz NOT NULL,
    PRIMARY KEY (route, board_id, actor_key, post_id)
);
CREATE INDEX publication_frequency_shadow_observation_time_idx ON content.publication_frequency_shadow_observation
    (route, board_id, actor_key, recorded_at, post_id);

CREATE TABLE content.publication_frequency_shadow_result (
    route integer NOT NULL CHECK (route BETWEEN 0 AND 65535),
    board_id uuid NOT NULL,
    actor_key bytea NOT NULL CHECK (octet_length(actor_key) = 32),
    terminal_minute timestamptz NOT NULL,
    state text NOT NULL CHECK (state IN ('signal','incomplete','no_signal')),
    event_id uuid,
    post_id uuid,
    thread_id uuid,
    revision_id uuid,
    recorded_at timestamptz,
    baseline_signal boolean,
    compared_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL,
    PRIMARY KEY (route, board_id, actor_key, terminal_minute),
    CHECK (
        (state = 'signal' AND event_id IS NOT NULL AND post_id IS NOT NULL AND thread_id IS NOT NULL
         AND revision_id IS NOT NULL AND recorded_at IS NOT NULL)
        OR
        (state <> 'signal' AND event_id IS NULL AND post_id IS NULL AND thread_id IS NULL
         AND revision_id IS NULL AND recorded_at IS NULL)
    )
);
CREATE INDEX publication_frequency_shadow_result_expiry_idx ON content.publication_frequency_shadow_result
    (expires_at, route, board_id, actor_key, terminal_minute);

CREATE TABLE content.publication_frequency_shadow_locator (
    route integer NOT NULL CHECK (route BETWEEN 0 AND 65535),
    account_id uuid NOT NULL,
    board_route integer NOT NULL CHECK (board_route BETWEEN 0 AND 65535),
    board_id uuid NOT NULL,
    actor_key bytea NOT NULL CHECK (octet_length(actor_key) = 32),
    write_until timestamptz NOT NULL,
    expires_at timestamptz NOT NULL,
    PRIMARY KEY (route, account_id, board_route, board_id, actor_key),
    CHECK (expires_at >= write_until)
);
CREATE INDEX publication_frequency_shadow_locator_expiry_idx ON content.publication_frequency_shadow_locator
    (expires_at, route, account_id, board_route, board_id, actor_key);

CREATE TABLE content.publication_frequency_shadow_coverage (
    route integer NOT NULL CHECK (route BETWEEN 0 AND 65535),
    bucket timestamptz NOT NULL,
    reason text NOT NULL CHECK (reason IN ('late','future','overflow','backlog')),
    count bigint NOT NULL CHECK (count > 0),
    PRIMARY KEY (route, bucket, reason)
);
CREATE INDEX publication_frequency_shadow_coverage_expiry_idx ON content.publication_frequency_shadow_coverage
    (bucket, route, reason);

ALTER TABLE content.account_erasure_progress DROP CONSTRAINT account_erasure_progress_phase_check;
ALTER TABLE content.account_erasure_progress
    ADD CONSTRAINT account_erasure_progress_phase_check
    CHECK (phase IN ('favorites','slow-mode','publication-shadow','authored','knowledge','uploads','reactions',
                     'poll-ballots','moderation','notices','proof','complete'));

-- migrate:down
-- Forward only. A live erasure must finish the Board cleanup before its phase or locator can be removed.
