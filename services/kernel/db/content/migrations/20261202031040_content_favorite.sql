-- migrate:up
CREATE TABLE content.favorite (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    favorite_id uuid NOT NULL,
    collection_id uuid,
    target_kind text NOT NULL,
    target_id uuid NOT NULL,
    post_id uuid,
    note text,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    ranked_at timestamptz NOT NULL,
    CONSTRAINT favorite_account_route_check
      CHECK (route = get_byte(uuid_send(account_id), 10) * 256 + get_byte(uuid_send(account_id), 11)),
    CONSTRAINT favorite_id_route_check
      CHECK (route = get_byte(uuid_send(favorite_id), 10) * 256 + get_byte(uuid_send(favorite_id), 11)),
    CONSTRAINT favorite_post_route_check
      CHECK (substring(uuid_send(target_id) from 11 for 2) = substring(uuid_send(post_id) from 11 for 2)),
    CONSTRAINT favorite_note_check CHECK (char_length(note) <= 1000),
    CONSTRAINT favorite_target_kind_check CHECK (target_kind = 'thread' OR
      (post_id IS NULL AND target_kind IN ('subject', 'realm', 'zone', 'collection'))),
    CONSTRAINT favorite_time_check
      CHECK (isfinite(created_at) AND isfinite(updated_at) AND isfinite(ranked_at)
             AND updated_at >= created_at AND ranked_at >= created_at),
    PRIMARY KEY (route, account_id, favorite_id),
    CONSTRAINT favorite_destination_target_key
      UNIQUE NULLS NOT DISTINCT (route, account_id, collection_id, target_kind, target_id, post_id)
);
CREATE INDEX favorite_created_idx ON content.favorite (route, account_id, collection_id, created_at, favorite_id);
CREATE INDEX favorite_ranked_idx ON content.favorite (route, account_id, collection_id, ranked_at, favorite_id);

-- migrate:down
DROP TABLE content.favorite;
