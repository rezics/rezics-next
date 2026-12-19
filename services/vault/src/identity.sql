CREATE TABLE IF NOT EXISTS vault_pairing (
    ticket text PRIMARY KEY,
    device uuid NOT NULL,
    challenge text NOT NULL UNIQUE,
    account text,
    expires timestamptz NOT NULL DEFAULT now() + interval '10 minutes'
);
CREATE INDEX IF NOT EXISTS vault_pair_expiry ON vault_pairing (expires);
CREATE TABLE IF NOT EXISTS vault_sessions (
    digest text PRIMARY KEY,
    device uuid NOT NULL,
    account text NOT NULL,
    expires timestamptz NOT NULL DEFAULT now() + interval '30 days'
);
CREATE INDEX IF NOT EXISTS vault_session_expiry ON vault_sessions (expires);
