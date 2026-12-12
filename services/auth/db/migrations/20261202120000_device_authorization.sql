-- migrate:up
CREATE UNLOGGED TABLE auth_device_authorization (
  device_hash text PRIMARY KEY,
  device_name text CHECK (char_length(device_name) BETWEEN 1 AND 64),
  requested_scope text NOT NULL CHECK (octet_length(requested_scope) BETWEEN 1 AND 512),
  user_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  next_poll_at timestamptz NOT NULL,
  interval_seconds integer NOT NULL DEFAULT 5 CHECK (interval_seconds BETWEEN 5 AND 600),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'denied', 'consumed')),
  source_session_id text REFERENCES session(id) ON DELETE CASCADE,
  source_binding text,
  source_slot integer CHECK (source_slot BETWEEN 1 AND 8),
  UNIQUE (source_session_id, source_slot),
  CHECK ((status = 'approved') = (source_session_id IS NOT NULL)),
  CHECK ((status = 'approved') = (source_binding IS NOT NULL)),
  CHECK ((status = 'approved') = (source_slot IS NOT NULL))
);
CREATE INDEX auth_device_authorization_expiry_idx ON auth_device_authorization (expires_at, device_hash);

-- One rotation family belongs to exactly one native session. Its deletion,
-- including eviction and account erasure, removes all renewal authority.
ALTER TABLE session
  ADD COLUMN device_grant_id text CHECK (device_grant_id ~ '^[A-Za-z0-9_-]{43}$'),
  ADD COLUMN device_name text CHECK (char_length(device_name) BETWEEN 1 AND 64),
  ADD COLUMN device_generation integer NOT NULL DEFAULT 0 CHECK (device_generation >= 0),
  ADD CONSTRAINT session_device_grant CHECK (
    (device_grant_id IS NULL OR "clientId" = 'rezics-launcher')
    AND (device_name IS NULL OR device_grant_id IS NOT NULL)
    AND (device_generation = 0 OR device_name IS NOT NULL)
  );
CREATE UNIQUE INDEX session_device_grant_idx ON session (device_grant_id) WHERE device_grant_id IS NOT NULL;

-- migrate:down
ALTER TABLE session DROP COLUMN device_grant_id, DROP COLUMN device_name, DROP COLUMN device_generation;
DROP TABLE public.auth_device_authorization;
