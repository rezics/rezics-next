-- migrate:up
-- Retain locally committed discovery witnesses when transferring a pre-launch installation.
-- Discovery in Main cannot hold the lock that advances a platform account.
ALTER TABLE access.account ADD COLUMN discovery_registration_parent bigint, ADD COLUMN discovery_registration_writes integer;
ALTER TABLE access.handle_claim ADD COLUMN discovery_registration_parent bigint, ADD COLUMN discovery_registration_writes integer;

-- migrate:down
ALTER TABLE access.account DROP COLUMN discovery_registration_parent, DROP COLUMN discovery_registration_writes;
ALTER TABLE access.handle_claim DROP COLUMN discovery_registration_parent, DROP COLUMN discovery_registration_writes;
