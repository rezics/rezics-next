-- migrate:up
-- Keep a version even when the owner removes the last view.
CREATE TABLE content.knowledge_memo_views (
    route integer NOT NULL CHECK (route BETWEEN 0 AND 65535),
    owner_account_id uuid NOT NULL,
    version_id uuid NOT NULL,
    views jsonb NOT NULL CHECK (jsonb_typeof(views) = 'array' AND jsonb_array_length(views) <= 24),
    PRIMARY KEY (route, owner_account_id)
);

-- migrate:down
DROP TABLE content.knowledge_memo_views;
