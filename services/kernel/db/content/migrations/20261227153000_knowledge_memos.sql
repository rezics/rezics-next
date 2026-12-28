-- migrate:up
CREATE TABLE content.knowledge_memo (
    route integer NOT NULL CHECK (route BETWEEN 0 AND 65535),
    memo_id uuid NOT NULL,
    owner_account_id uuid NOT NULL,
    version_id uuid NOT NULL,
    head_revision_id uuid,
    pinned boolean NOT NULL DEFAULT false,
    tags text[] NOT NULL DEFAULT '{}'
        CHECK (cardinality(tags) <= 12 AND array_position(tags, NULL) IS NULL),
    task_total integer NOT NULL,
    task_open integer NOT NULL,
    CONSTRAINT knowledge_memo_task_counts CHECK (task_open BETWEEN 0 AND task_total),
    folded_text text COLLATE "C" NOT NULL CHECK (octet_length(folded_text) BETWEEN 1 AND 4194304),
    created_at timestamptz NOT NULL CHECK (isfinite(created_at)),
    original_captured_at timestamptz CHECK (
        original_captured_at >= '0001-01-01T00:00:00Z'::timestamptz AND original_captured_at <= created_at
    ),
    captured_at timestamptz GENERATED ALWAYS AS (COALESCE(original_captured_at, created_at)) STORED NOT NULL,
    deleted_at timestamptz CHECK (isfinite(deleted_at)),
    purge_order uuid NOT NULL DEFAULT gen_random_uuid(),
    purge_started_at timestamptz CHECK (isfinite(purge_started_at)),
    legal_hold boolean NOT NULL DEFAULT false,
    PRIMARY KEY (route, memo_id),
    CHECK (route = get_byte(uuid_send(memo_id), 10) * 256 + get_byte(uuid_send(memo_id), 11)),
    CHECK (route = get_byte(uuid_send(owner_account_id), 10) * 256 + get_byte(uuid_send(owner_account_id), 11)),
    CHECK (route = get_byte(uuid_send(version_id), 10) * 256 + get_byte(uuid_send(version_id), 11)),
    CHECK (head_revision_id IS NOT NULL OR purge_started_at IS NOT NULL)
);

-- Active tag membership belongs to the memo. No independent retention or visibility.
CREATE TABLE content.knowledge_memo_tag (
    route integer NOT NULL,
    memo_id uuid NOT NULL,
    slot smallint NOT NULL CHECK (slot BETWEEN 1 AND 12),
    owner_account_id uuid NOT NULL,
    tag_key text COLLATE "C" NOT NULL CHECK (char_length(tag_key) BETWEEN 1 AND 96),
    captured_at timestamptz NOT NULL,
    PRIMARY KEY (route, memo_id, slot),
    FOREIGN KEY (route, memo_id) REFERENCES content.knowledge_memo (route, memo_id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX knowledge_memo_tag_capture
    ON content.knowledge_memo_tag (route, owner_account_id, tag_key, captured_at DESC, memo_id DESC);

CREATE TABLE content.knowledge_memo_revision (
    route integer NOT NULL,
    memo_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    created_at timestamptz NOT NULL CHECK (isfinite(created_at)),
    canonical_bytes bytea NOT NULL CHECK (octet_length(canonical_bytes) BETWEEN 1 AND 2097152),
    body_sha256 bytea NOT NULL CHECK (octet_length(body_sha256) = 32),
    excerpt text NOT NULL CHECK (char_length(excerpt) BETWEEN 1 AND 160),
    subject_ids uuid[] NOT NULL DEFAULT '{}'
        CHECK (cardinality(subject_ids) <= 16 AND array_position(subject_ids, NULL) IS NULL),
    PRIMARY KEY (route, memo_id, revision_id),
    CHECK (route = get_byte(uuid_send(revision_id), 10) * 256 + get_byte(uuid_send(revision_id), 11)),
    FOREIGN KEY (route, memo_id) REFERENCES content.knowledge_memo (route, memo_id)
);

ALTER TABLE content.knowledge_memo ADD CONSTRAINT knowledge_memo_head_fk
    FOREIGN KEY (route, memo_id, head_revision_id)
    REFERENCES content.knowledge_memo_revision (route, memo_id, revision_id) DEFERRABLE INITIALLY DEFERRED;

CREATE UNIQUE INDEX knowledge_memo_owner ON content.knowledge_memo (route, owner_account_id, memo_id);

-- A reference belongs to the current pair of memos. Both directions are paged and drained explicitly.
CREATE TABLE content.knowledge_memo_relation (
    route integer NOT NULL,
    owner_account_id uuid NOT NULL,
    relation_id uuid NOT NULL,
    source_id uuid NOT NULL,
    target_id uuid NOT NULL,
    created_at timestamptz NOT NULL CHECK (isfinite(created_at)),
    PRIMARY KEY (route, relation_id),
    UNIQUE (route, owner_account_id, source_id, target_id),
    CHECK (source_id <> target_id),
    CHECK (route = get_byte(uuid_send(relation_id), 10) * 256 + get_byte(uuid_send(relation_id), 11)),
    FOREIGN KEY (route, owner_account_id, source_id) REFERENCES content.knowledge_memo (route, owner_account_id, memo_id),
    FOREIGN KEY (route, owner_account_id, target_id) REFERENCES content.knowledge_memo (route, owner_account_id, memo_id)
);
CREATE INDEX knowledge_memo_outgoing ON content.knowledge_memo_relation
    (route, owner_account_id, source_id, created_at DESC, relation_id DESC);
CREATE INDEX knowledge_memo_incoming ON content.knowledge_memo_relation
    (route, owner_account_id, target_id, created_at DESC, relation_id DESC);


CREATE INDEX knowledge_memo_unheld ON content.knowledge_memo (route, owner_account_id, memo_id) WHERE NOT legal_hold;
CREATE INDEX knowledge_memo_active ON content.knowledge_memo (route, owner_account_id, captured_at DESC, memo_id DESC)
    WHERE deleted_at IS NULL AND purge_started_at IS NULL;
CREATE INDEX knowledge_memo_pin ON content.knowledge_memo (route, owner_account_id, pinned, captured_at DESC, memo_id DESC)
    WHERE deleted_at IS NULL AND purge_started_at IS NULL;
-- Both the combined checklist timeline and a single status must seek in capture order.
CREATE INDEX knowledge_memo_tasks ON content.knowledge_memo (route, owner_account_id, captured_at DESC, memo_id DESC)
    WHERE deleted_at IS NULL AND purge_started_at IS NULL AND task_total > 0;
CREATE INDEX knowledge_memo_task_status ON content.knowledge_memo
    (route, owner_account_id, (CASE WHEN task_open > 0 THEN 'open' ELSE 'done' END), captured_at DESC, memo_id DESC)
    WHERE deleted_at IS NULL AND purge_started_at IS NULL AND task_total > 0;
CREATE INDEX knowledge_memo_trash ON content.knowledge_memo (route, owner_account_id, deleted_at DESC, memo_id DESC)
    WHERE deleted_at IS NOT NULL AND purge_started_at IS NULL;
CREATE UNIQUE INDEX knowledge_memo_due ON content.knowledge_memo (deleted_at, route, purge_order)
    WHERE deleted_at IS NOT NULL AND NOT legal_hold;
CREATE INDEX knowledge_memo_history ON content.knowledge_memo_revision (route, memo_id, created_at DESC, revision_id DESC);

-- The owner detaches the head before draining revisions in bounded batches.
CREATE FUNCTION content.guard_memo_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' AND EXISTS (
        SELECT 1 FROM content.knowledge_memo
        WHERE route = OLD.route AND memo_id = OLD.memo_id
          AND purge_started_at IS NOT NULL AND head_revision_id IS NULL AND NOT legal_hold
    ) THEN RETURN OLD; END IF;
    RAISE EXCEPTION 'Memo revisions are immutable' USING ERRCODE = '23514';
END;
$$;
CREATE TRIGGER knowledge_memo_revision_immutable BEFORE UPDATE OR DELETE ON content.knowledge_memo_revision
FOR EACH ROW EXECUTE FUNCTION content.guard_memo_revision();

-- migrate:down
ALTER TABLE content.knowledge_memo DROP CONSTRAINT knowledge_memo_head_fk;
DROP TABLE content.knowledge_memo_revision;
DROP FUNCTION content.guard_memo_revision();
DROP TABLE content.knowledge_memo_relation;
DROP TABLE content.knowledge_memo_tag;
DROP TABLE content.knowledge_memo;
