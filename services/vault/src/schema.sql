-- PostgreSQL 15+. Use a dedicated database.
CREATE TABLE IF NOT EXISTS vault_profiles (
    id uuid PRIMARY KEY,
    account text UNIQUE NOT NULL,
    public_key text NOT NULL,
    signing_key text NOT NULL,
    wrapped_key text NOT NULL,
    recovery text NOT NULL
);
CREATE TABLE IF NOT EXISTS vault_devices (
    profile uuid REFERENCES vault_profiles,
    id uuid NOT NULL,
    last_seen timestamptz NOT NULL DEFAULT clock_timestamp(),
    label jsonb,
    revoked boolean NOT NULL DEFAULT false,
    PRIMARY KEY (profile, id)
);
CREATE TABLE IF NOT EXISTS vaults (
    id uuid PRIMARY KEY,
    owner uuid NOT NULL REFERENCES vault_profiles,
    destroy_key text NOT NULL,
    epoch bigint NOT NULL DEFAULT 1,
    head bigint NOT NULL DEFAULT 0,
    recorded timestamptz(3),
    destroyed boolean NOT NULL DEFAULT false
);
CREATE TABLE IF NOT EXISTS vault_grants (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    vault uuid NOT NULL REFERENCES vaults,
    recipient uuid NOT NULL REFERENCES vault_profiles,
    item uuid,
    writable boolean NOT NULL,
    history boolean NOT NULL,
    proof text,
    UNIQUE NULLS NOT DISTINCT (vault, recipient, item),
    UNIQUE (vault, id)
);
CREATE INDEX IF NOT EXISTS vault_membership ON vault_grants (recipient, vault);
CREATE TABLE IF NOT EXISTS vault_commits (
    vault uuid NOT NULL REFERENCES vaults,
    seq bigint NOT NULL,
    id uuid NOT NULL,
    actor uuid NOT NULL REFERENCES vault_profiles,
    device uuid NOT NULL,
    recorded timestamptz NOT NULL,
    created timestamptz NOT NULL,
    digest bytea NOT NULL,
    PRIMARY KEY (vault, seq),
    UNIQUE (vault, id)
);
CREATE TABLE IF NOT EXISTS vault_revisions (
    vault uuid NOT NULL,
    id uuid NOT NULL,
    seq bigint NOT NULL,
    ordinal bigint NOT NULL,
    item uuid NOT NULL,
    parents uuid[] NOT NULL,
    restored_from uuid,
    ciphertext text,
    is_head boolean NOT NULL DEFAULT true,
    PRIMARY KEY (vault, id),
    FOREIGN KEY (vault, seq) REFERENCES vault_commits ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS vault_changes ON vault_revisions (vault, seq, ordinal);
CREATE INDEX IF NOT EXISTS vault_items ON vault_revisions (vault, item);
CREATE INDEX IF NOT EXISTS vault_heads ON vault_revisions (vault, item) WHERE is_head;
-- Overlapping item and vault grants have independent lifetimes and visibility boundaries.
-- The immutable position locates a revision and orders the envelopes for each grant.
CREATE TABLE IF NOT EXISTS vault_boxes (
    vault uuid NOT NULL,
    seq bigint NOT NULL,
    ordinal bigint NOT NULL,
    access_id bigint NOT NULL,
    box text,
    PRIMARY KEY (vault, seq, ordinal, access_id),
    FOREIGN KEY (vault, seq, ordinal) REFERENCES vault_revisions (vault, seq, ordinal) ON DELETE CASCADE,
    FOREIGN KEY (vault, access_id) REFERENCES vault_grants (vault, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS vault_delivery ON vault_boxes (vault, access_id, seq);
CREATE TABLE IF NOT EXISTS vault_audit (
    seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    vault uuid NOT NULL,
    recorded timestamptz NOT NULL DEFAULT clock_timestamp(),
    actor uuid NOT NULL,
    device uuid NOT NULL,
    action text NOT NULL,
    target uuid,
    item uuid
);
CREATE INDEX IF NOT EXISTS vault_events ON vault_audit (vault, seq);

-- A restored snapshot may predate even the profile and vault being erased.
CREATE TABLE IF NOT EXISTS vault_erasures (
    vault uuid NOT NULL,
    id uuid NOT NULL,
    kind text NOT NULL,
    target uuid NOT NULL,
    owner uuid NOT NULL,
    destroy_key text NOT NULL,
    signature text NOT NULL,
    PRIMARY KEY (vault, id)
);
CREATE INDEX IF NOT EXISTS vault_tombstones ON vault_erasures (vault, kind, target);
CREATE TABLE IF NOT EXISTS vault_journal (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    installation uuid NOT NULL
);

-- Disabled ids remain spent. An old enrollment cannot reactivate after a revocation.
CREATE TABLE IF NOT EXISTS vault_trust (
    id uuid PRIMARY KEY,
    profile uuid NOT NULL,
    device uuid NOT NULL,
    verifier text NOT NULL,
    proof text NOT NULL,
    disabled boolean NOT NULL DEFAULT false,
    FOREIGN KEY (profile, device) REFERENCES vault_devices,
    UNIQUE (profile, id)
);
CREATE UNIQUE INDEX IF NOT EXISTS vault_one_trust ON vault_trust(profile,device) WHERE NOT disabled;

-- The emergency invitation owns the transfer. Deleting it revokes future delegation.
CREATE TABLE IF NOT EXISTS vault_takeovers (
    emergency uuid PRIMARY KEY REFERENCES vault_emergency ON DELETE CASCADE,
    envelope text,
    proof text,
    completed timestamptz,
    CHECK ((completed IS NULL) = (envelope IS NOT NULL AND proof IS NOT NULL))
);
