-- migrate:up
-- Keep pairwise identifiers stable when the issuer rotates its transport secrets.
ALTER TABLE public."user" ADD COLUMN connect_subject_seed uuid NOT NULL DEFAULT gen_random_uuid();

-- Product grouping and admission stay on the owned client. Existing owner
-- indexes, consent custody and native erasure fencing cover both lifetimes.
ALTER TABLE public.auth_client
  ADD COLUMN developer_app uuid,
  ADD COLUMN developer_status text;

-- One outstanding authorization code per subject/client. The opaque digest
-- carries no session, redirect, nonce or user metadata.
ALTER TABLE public.auth_consent ADD COLUMN connect_code_hash text;

CREATE INDEX auth_client_developer_queue ON public.auth_client (client_id)
  WHERE developer_status='submitted';

-- migrate:down
ALTER TABLE public."user" DROP COLUMN connect_subject_seed;
DROP INDEX public.auth_client_developer_queue;
ALTER TABLE public.auth_consent DROP COLUMN connect_code_hash;
ALTER TABLE public.auth_client DROP COLUMN developer_status, DROP COLUMN developer_app;
