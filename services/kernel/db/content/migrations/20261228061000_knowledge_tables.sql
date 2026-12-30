-- migrate:up
-- One private current table. The summary never depends on parsing or fetching the document.
CREATE TABLE content.knowledge_table (
    deleted_at timestamptz,
    route integer NOT NULL CHECK (route BETWEEN 0 AND 65535),
    owner_account_id uuid NOT NULL,
    table_id uuid NOT NULL,
    version_id uuid NOT NULL,
    name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80 AND name !~ '[[:cntrl:]]'),
    row_count integer NOT NULL CHECK (row_count BETWEEN 0 AND 200),
    table_bytes bytea NOT NULL CHECK (octet_length(table_bytes) BETWEEN 1 AND 3145728),
    created_at timestamptz NOT NULL CHECK (isfinite(created_at)),
    saved_at timestamptz NOT NULL CHECK (isfinite(saved_at)),
    legal_hold boolean NOT NULL DEFAULT false,
    PRIMARY KEY (route, owner_account_id, table_id),
    CHECK (route = get_byte(uuid_send(owner_account_id), 10) * 256 + get_byte(uuid_send(owner_account_id), 11)),
    CHECK (route = get_byte(uuid_send(table_id), 10) * 256 + get_byte(uuid_send(table_id), 11)),
    CHECK (route = get_byte(uuid_send(version_id), 10) * 256 + get_byte(uuid_send(version_id), 11))
);

-- A saved table does not move past an in-progress listing when its name or body changes.
CREATE INDEX knowledge_table_created ON content.knowledge_table
    (route, owner_account_id, created_at DESC, table_id DESC) WHERE deleted_at IS NULL;
CREATE INDEX knowledge_table_unheld ON content.knowledge_table
    (route, owner_account_id, table_id) WHERE NOT legal_hold;

-- migrate:down
DROP TABLE content.knowledge_table;
