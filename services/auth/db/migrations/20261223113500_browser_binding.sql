-- migrate:up
-- This must survive a database restart. A missing row means a browser without DBSC.
CREATE TABLE public.auth_browser_binding (
  session_id text PRIMARY KEY REFERENCES public.session(id) ON DELETE CASCADE,
  handle text UNIQUE NOT NULL,
  public_key jsonb,
  challenge text,
  challenge_expires timestamptz NOT NULL,
  grant_digest text,
  grant_expires timestamptz,
  CHECK ((public_key IS NULL) = (grant_digest IS NULL)),
  CHECK ((public_key IS NULL) = (grant_expires IS NULL))
);

-- migrate:down
DROP TABLE public.auth_browser_binding;
