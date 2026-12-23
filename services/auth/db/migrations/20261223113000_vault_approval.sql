-- migrate:up
-- A review is disposable. An issuer restart never turns an unfinished request into a grant.
CREATE UNLOGGED TABLE public.auth_vault_review (
  session_id text PRIMARY KEY REFERENCES public.auth_installation_session(session_id) ON DELETE CASCADE,
  review uuid NOT NULL UNIQUE,
  fingerprint text NOT NULL,
  suffix text NOT NULL,
  callback text NOT NULL,
  approved boolean NOT NULL DEFAULT false,
  expires_at timestamptz NOT NULL
);

-- migrate:down
DROP TABLE public.auth_vault_review;
