-- PostgreSQL 15+. Use a dedicated database.
CREATE TABLE IF NOT EXISTS vault_profiles (
    id uuid PRIMARY KEY,
    account text NOT NULL,
    domain text NOT NULL CHECK (domain IN ('managed','independent')),
    UNIQUE (account, domain),
    CHECK ((domain='managed') = (substr(id::text,15,1)='8')),
    public_key text NOT NULL,
    signing_key text NOT NULL,
    protection_id uuid NOT NULL,
    wrapped_key text,
    recovery text,
    recovery_verifier text,
    CHECK ((domain='managed' AND wrapped_key IS NULL AND recovery IS NULL AND recovery_verifier IS NULL)
        OR (domain='independent' AND recovery IS NOT NULL AND recovery_verifier IS NOT NULL)),
    UNIQUE (id,domain)
);
-- Offline recovery custody and online signing custody use separate wrapping keys.
CREATE TABLE IF NOT EXISTS vault_managed_keys (
    profile uuid PRIMARY KEY,
    domain text NOT NULL DEFAULT 'managed' CHECK (domain='managed'),
    FOREIGN KEY (profile,domain) REFERENCES vault_profiles (id,domain),
    content bytea NOT NULL,
    authority bytea NOT NULL
);
CREATE TABLE IF NOT EXISTS vault_managed_releases (
    seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    profile uuid NOT NULL REFERENCES vault_managed_keys,
    device uuid NOT NULL,
    recorded timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE IF NOT EXISTS vault_devices (
    installation text NOT NULL,
    profile uuid REFERENCES vault_profiles,
    id uuid NOT NULL,
    last_seen timestamptz NOT NULL DEFAULT clock_timestamp(),
    label jsonb,
    revoked boolean NOT NULL DEFAULT false,
    can_approve boolean NOT NULL DEFAULT false,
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
CREATE TABLE IF NOT EXISTS vault_emergency (
    id uuid PRIMARY KEY,
    owner uuid NOT NULL REFERENCES vault_profiles,
    contact uuid NOT NULL REFERENCES vault_profiles CHECK (contact<>owner),
    role text NOT NULL CHECK (role IN ('read','takeover')),
    vault uuid REFERENCES vaults,
    delay integer NOT NULL CHECK (delay IN (7,14,30)),
    status text NOT NULL DEFAULT 'invited' CHECK (status IN ('invited','accepted','confirmed','requested','granted')),
    version integer NOT NULL DEFAULT 1,
    requested timestamptz,
    deadline timestamptz,
    CHECK ((role='read') = (vault IS NOT NULL)),
    CHECK ((status IN ('requested','granted')) = (requested IS NOT NULL)),
    CHECK ((requested IS NULL) = (deadline IS NULL)),
    UNIQUE NULLS NOT DISTINCT (owner, contact, vault),
    UNIQUE (id, vault, contact)
);
CREATE INDEX IF NOT EXISTS vault_emergency_inbox ON vault_emergency (contact);
-- Preserve the identity of withdrawn invitations without keeping their key envelopes alive.
CREATE TABLE IF NOT EXISTS vault_emergency_audit (
    seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    recorded timestamptz NOT NULL DEFAULT clock_timestamp(),
    emergency uuid NOT NULL,
    owner uuid NOT NULL,
    contact uuid NOT NULL,
    vault uuid,
    delay integer NOT NULL,
    action text NOT NULL,
    actor uuid,
    device uuid
);
CREATE UNIQUE INDEX IF NOT EXISTS vault_invitation_id ON vault_emergency_audit (emergency) WHERE action='invite';
CREATE INDEX IF NOT EXISTS vault_emergency_owner_events ON vault_emergency_audit (owner, seq);
CREATE INDEX IF NOT EXISTS vault_emergency_contact_events ON vault_emergency_audit (contact, seq);
CREATE TABLE IF NOT EXISTS vault_grants (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    vault uuid NOT NULL REFERENCES vaults,
    recipient uuid NOT NULL REFERENCES vault_profiles,
    item uuid,
    writable boolean NOT NULL,
    history boolean NOT NULL,
    proof text,
    emergency uuid UNIQUE,
    FOREIGN KEY (emergency, vault, recipient) REFERENCES vault_emergency (id, vault, contact) ON DELETE CASCADE,
    CHECK (emergency IS NULL OR (item IS NULL AND NOT writable AND NOT history AND proof IS NOT NULL)),
    UNIQUE NULLS NOT DISTINCT (vault, recipient, item, emergency),
    UNIQUE (vault, id)
);
CREATE INDEX IF NOT EXISTS vault_membership ON vault_grants (recipient, vault);
-- Only encryption and envelope storage need to include standby recipients.
CREATE OR REPLACE VIEW vault_access AS
    SELECT g.* FROM vault_grants g WHERE g.emergency IS NULL OR EXISTS (
        SELECT 1 FROM vault_emergency e WHERE e.id=g.emergency AND e.status='granted'
    );
CREATE TABLE IF NOT EXISTS vault_commits (
    vault uuid NOT NULL REFERENCES vaults,
    seq bigint NOT NULL,
    id uuid NOT NULL,
    actor uuid NOT NULL REFERENCES vault_profiles,
    device uuid NOT NULL,
    recorded timestamptz NOT NULL,
    created timestamptz NOT NULL,
    review jsonb,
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
    file_version uuid,
    chunks text[],
    CHECK ((file_version IS NULL) = (chunks IS NULL)),
    CHECK (file_version IS NULL OR (ciphertext IS NOT NULL AND cardinality(chunks)>0)),
    is_head boolean NOT NULL DEFAULT true,
    PRIMARY KEY (vault, id),
    FOREIGN KEY (vault, seq) REFERENCES vault_commits ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS vault_changes ON vault_revisions (vault, seq, ordinal);
CREATE INDEX IF NOT EXISTS vault_items ON vault_revisions (vault, item);
CREATE INDEX IF NOT EXISTS vault_heads ON vault_revisions (vault, item) WHERE is_head;
CREATE INDEX IF NOT EXISTS vault_file_references ON vault_revisions (vault, file_version)
    WHERE file_version IS NOT NULL;
-- A private staging object becomes visible in the transaction that commits the revision.
-- Different writers cannot supply or replace one another's uncommitted parts.
CREATE TABLE IF NOT EXISTS vault_objects (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    vault uuid NOT NULL REFERENCES vaults,
    revision uuid NOT NULL,
    actor uuid NOT NULL REFERENCES vault_profiles,
    item uuid NOT NULL,
    parts bigint NOT NULL CHECK (parts>0),
    touched timestamptz DEFAULT clock_timestamp(), -- NULL once committed
    UNIQUE (vault, revision, actor)
);
CREATE UNIQUE INDEX IF NOT EXISTS vault_committed_objects ON vault_objects (vault, revision) WHERE touched IS NULL;
CREATE INDEX IF NOT EXISTS vault_staged_objects ON vault_objects (touched) WHERE touched IS NOT NULL;
CREATE TABLE IF NOT EXISTS vault_chunks (
    object_id bigint NOT NULL REFERENCES vault_objects ON DELETE CASCADE,
    position bigint NOT NULL CHECK (position>=0),
    digest text NOT NULL,
    data bytea NOT NULL,
    PRIMARY KEY (object_id, position)
);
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
    device_wrap text,
    proof text NOT NULL,
    disabled boolean NOT NULL DEFAULT false,
    CHECK (disabled = (device_wrap IS NULL)),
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
    CHECK ((completed IS NULL) = (envelope IS NOT NULL) AND (envelope IS NULL) = (proof IS NULL))
);

-- Pending notifications are disposable. A canceled request loses its reminders.
CREATE TABLE IF NOT EXISTS vault_emergency_alerts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    emergency uuid NOT NULL REFERENCES vault_emergency ON DELETE CASCADE,
    kind text NOT NULL CHECK (kind IN ('request','reminder','claim','takeover')),
    due timestamptz NOT NULL,
    attempts integer NOT NULL DEFAULT 0,
    UNIQUE (emergency, kind)
);
CREATE INDEX IF NOT EXISTS vault_emergency_alert_due ON vault_emergency_alerts (due);
