-- migrate:up
CREATE TABLE content.publication_frequency_window (
    route integer NOT NULL,
    board_id uuid NOT NULL,
    actor_key bytea NOT NULL CHECK (octet_length(actor_key) = 32),
    starts_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL,
    post_ids uuid[] NOT NULL CHECK (cardinality(post_ids) BETWEEN 1 AND 6),
    PRIMARY KEY (route, board_id, actor_key, starts_at),
    CHECK (route = get_byte(uuid_send(board_id), 10) * 256 + get_byte(uuid_send(board_id), 11))
);
CREATE INDEX publication_frequency_window_expiry_idx
    ON content.publication_frequency_window (expires_at, route, board_id, actor_key, starts_at);

CREATE INDEX publication_frequency_window_route_expiry_idx
    ON content.publication_frequency_window (route, expires_at);

CREATE TABLE content.publication_frequency_signal (
    route integer NOT NULL,
    board_id uuid NOT NULL,
    signal_id uuid NOT NULL,
    post_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    detected_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL,
    assessment jsonb CHECK (assessment IS NULL OR octet_length(assessment::text) <= 2048),
    PRIMARY KEY (route, board_id, signal_id),
    CHECK (route = get_byte(uuid_send(board_id), 10) * 256 + get_byte(uuid_send(board_id), 11))
);
CREATE INDEX publication_frequency_signal_page_idx
    ON content.publication_frequency_signal (route, board_id, detected_at DESC, signal_id DESC);
CREATE INDEX publication_frequency_signal_expiry_idx
    ON content.publication_frequency_signal (expires_at, route, board_id, signal_id);

CREATE INDEX publication_frequency_signal_route_expiry_idx
    ON content.publication_frequency_signal (route, expires_at);

-- migrate:down
DROP TABLE content.publication_frequency_signal;
DROP TABLE content.publication_frequency_window;
