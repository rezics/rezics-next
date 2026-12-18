-- migrate:up
ALTER TABLE access.account_preferences
  ADD COLUMN sidebar jsonb
  CHECK (jsonb_typeof(sidebar) = 'object' AND octet_length(sidebar::text) <= 65536);

-- migrate:down
ALTER TABLE access.account_preferences DROP COLUMN sidebar;
