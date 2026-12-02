-- migrate:up
CREATE UNLOGGED TABLE auth_device_authorization (
  device_hash text PRIMARY KEY,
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

-- migrate:down
DROP TABLE public.auth_device_authorization;
