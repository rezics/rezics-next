-- migrate:up
-- Personal clients have no organization revision. Every team transition rotates it.
ALTER TABLE public.auth_client ADD COLUMN developer_organization_revision uuid;

-- migrate:down
ALTER TABLE public.auth_client DROP COLUMN developer_organization_revision;
