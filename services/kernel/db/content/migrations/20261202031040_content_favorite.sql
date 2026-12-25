-- migrate:up
CREATE TABLE content.favorite (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    favorite_id uuid NOT NULL,
    target_family text NOT NULL,
    target_id uuid NOT NULL,
    note text,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    ranked_at timestamptz NOT NULL,
    CONSTRAINT favorite_account_route_check
      CHECK (route = get_byte(uuid_send(account_id), 10) * 256 + get_byte(uuid_send(account_id), 11)),
    CONSTRAINT favorite_id_route_check
      CHECK (route = get_byte(uuid_send(favorite_id), 10) * 256 + get_byte(uuid_send(favorite_id), 11)),
    CONSTRAINT favorite_note_check CHECK (char_length(note) <= 1000),
    CONSTRAINT favorite_target_family_check
      CHECK (target_family IN ('subject', 'thread', 'post', 'realm', 'zone', 'collection', 'conversation')),
    CONSTRAINT favorite_time_check
      CHECK (isfinite(created_at) AND isfinite(updated_at) AND isfinite(ranked_at)
             AND updated_at >= created_at AND ranked_at >= created_at),
    PRIMARY KEY (route, account_id, favorite_id),
    CONSTRAINT favorite_target_key
      UNIQUE (route, account_id, target_family, target_id)
);
CREATE INDEX favorite_created_idx ON content.favorite (route, account_id, created_at, favorite_id);
CREATE INDEX favorite_ranked_idx ON content.favorite (route, account_id, ranked_at, favorite_id);

-- migrate:down
DROP TABLE content.favorite;
