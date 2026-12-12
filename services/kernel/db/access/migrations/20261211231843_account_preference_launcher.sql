-- migrate:up
ALTER TABLE access.account_preferences
  ADD COLUMN launcher jsonb NOT NULL DEFAULT '{}'
  CHECK (jsonb_typeof(launcher) = 'object' AND octet_length(launcher::text) <= 16384);

-- migrate:down
ALTER TABLE access.account_preferences DROP COLUMN launcher;
