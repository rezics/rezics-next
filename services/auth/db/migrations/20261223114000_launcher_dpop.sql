-- migrate:up
ALTER TABLE auth_device_authorization
  ADD COLUMN dpop_jkt text NOT NULL CHECK (dpop_jkt ~ '^[A-Za-z0-9_-]{43}$');
ALTER TABLE session
  ADD COLUMN dpop_jkt text CHECK (dpop_jkt ~ '^[A-Za-z0-9_-]{43}$'),
  ADD CONSTRAINT launcher_dpop_binding CHECK ((device_grant_id IS NULL) = (dpop_jkt IS NULL));

-- Logged across restarts. No token, JWK, request path or human identifier in replay protection.
CREATE TABLE auth_dpop_replay (
  digest text PRIMARY KEY CHECK (digest ~ '^[A-Za-z0-9_-]{43}$'),
  expires_at timestamptz NOT NULL DEFAULT clock_timestamp() + interval '125 seconds'
);
CREATE INDEX auth_dpop_replay_expiry_idx ON auth_dpop_replay (expires_at, digest);

-- migrate:down
DROP TABLE auth_dpop_replay;
ALTER TABLE session DROP COLUMN dpop_jkt;
ALTER TABLE auth_device_authorization DROP COLUMN dpop_jkt;
