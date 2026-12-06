-- migrate:up
ALTER TABLE semantic.inbound_link
  ADD COLUMN source_key_revision integer NOT NULL DEFAULT 0 CHECK (source_key_revision >= 0);

ALTER TABLE semantic.outbound_link
  ADD COLUMN source_key_revision integer NOT NULL DEFAULT 0 CHECK (source_key_revision >= 0);

-- migrate:down
ALTER TABLE semantic.outbound_link DROP COLUMN source_key_revision;
ALTER TABLE semantic.inbound_link DROP COLUMN source_key_revision;
