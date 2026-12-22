CREATE TABLE IF NOT EXISTS vault_pairing (
    ticket text PRIMARY KEY,
    device uuid NOT NULL,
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
    device uuid NOT NULL,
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
    base bytea NOT NULL,
    expires timestamptz(3) NOT NULL DEFAULT clock_timestamp() + interval '10 minutes',
    authority uuid,
    envelope text,
    proof text,
    FOREIGN KEY (profile,device) REFERENCES vault_devices,
    FOREIGN KEY (profile,authority) REFERENCES vault_trust(profile,id),
    UNIQUE (profile,device),
    CHECK ((authority IS NULL) = (envelope IS NULL) AND (envelope IS NULL) = (proof IS NULL))
);
CREATE INDEX IF NOT EXISTS vault_pairing_login ON vault_pairing (account, generation);
CREATE INDEX IF NOT EXISTS vault_session_login ON vault_sessions (account, generation);
CREATE INDEX IF NOT EXISTS vault_session_expiry ON vault_sessions (expires);
