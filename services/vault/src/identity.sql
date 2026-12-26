CREATE TABLE IF NOT EXISTS vault_pairing (
    ticket text PRIMARY KEY,
    device uuid NOT NULL,
    domain text NOT NULL CHECK (domain IN ('managed','independent')),
    installation text NOT NULL,
    handoff uuid UNIQUE,
    handoff_deadline timestamptz,
    CHECK ((handoff IS NULL) = (handoff_deadline IS NULL)),
    challenge text NOT NULL UNIQUE,
    account text,
    generation text CHECK (generation IS NULL OR account IS NOT NULL),
    expires timestamptz NOT NULL DEFAULT now() + interval '10 minutes'
);
CREATE INDEX IF NOT EXISTS vault_pair_expiry ON vault_pairing (expires);
CREATE TABLE IF NOT EXISTS vault_sessions (
    digest text PRIMARY KEY,
    delegation uuid,
    issued timestamptz NOT NULL DEFAULT now(),
    released timestamptz,
    device uuid NOT NULL,
    domain text NOT NULL CHECK (domain IN ('managed','independent')),
    installation text NOT NULL,
    handoff uuid UNIQUE,
    handoff_deadline timestamptz,
    CHECK ((handoff IS NULL) = (handoff_deadline IS NULL)),
    account text NOT NULL,
    generation text,
    owner_generation text,
    CHECK ((owner_generation IS NULL) = (generation IS NULL OR delegation IS NULL)),
    expires timestamptz NOT NULL DEFAULT now() + interval '30 days'
);
-- Delivery expires with the exact account approval. Never include it in server backups.
CREATE TABLE IF NOT EXISTS vault_recovery_requests (
    id uuid PRIMARY KEY,
    profile uuid NOT NULL,
    device uuid NOT NULL,
    session_digest text NOT NULL REFERENCES vault_sessions ON DELETE CASCADE,
    public_key text NOT NULL,
    base uuid NOT NULL,
    handoff uuid UNIQUE,
    purpose text NOT NULL CHECK (purpose IN ('unlock','reset')),
    binding text NOT NULL,
    promote boolean NOT NULL DEFAULT false,
    expires timestamptz(3) NOT NULL DEFAULT clock_timestamp() + interval '10 minutes',
    authority uuid,
    authorizing_session text REFERENCES vault_sessions(digest) ON DELETE CASCADE,
    claimed_at timestamptz,
    CHECK ((authority IS NULL) = (authorizing_session IS NULL)),
    CHECK (authority IS NOT NULL OR claimed_at IS NULL),
    envelope text,
    proof text,
    FOREIGN KEY (profile,device) REFERENCES vault_devices,
    FOREIGN KEY (profile,authority) REFERENCES vault_trust(profile,id),
    UNIQUE (profile,device),
    CHECK ((authority IS NULL) = (envelope IS NULL) AND (envelope IS NULL) = (proof IS NULL))
);
CREATE INDEX IF NOT EXISTS vault_transfer_source ON vault_recovery_requests(authorizing_session);
CREATE INDEX IF NOT EXISTS vault_transfer_target ON vault_recovery_requests(session_digest);
CREATE INDEX IF NOT EXISTS vault_pairing_login ON vault_pairing (account, generation);
CREATE INDEX IF NOT EXISTS vault_session_login ON vault_sessions (account, generation);
CREATE INDEX IF NOT EXISTS vault_session_expiry ON vault_sessions (expires);

-- Record proofs independently of a request's effects. Retry always uses a fresh signature.
CREATE TABLE IF NOT EXISTS vault_session_proofs (
    installation text NOT NULL,
    nonce uuid NOT NULL,
    expires timestamptz NOT NULL,
    PRIMARY KEY (installation,nonce)
);
CREATE INDEX IF NOT EXISTS vault_session_proof_expiry ON vault_session_proofs (expires);
