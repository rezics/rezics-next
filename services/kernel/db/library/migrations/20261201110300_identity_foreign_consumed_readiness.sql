-- migrate:up
ALTER TABLE library.identity_epoch_foreign_consumed_ticket
  ADD COLUMN source_ready jsonb NOT NULL CHECK (octet_length(source_ready::text)<=256);

-- migrate:down
ALTER TABLE library.identity_epoch_foreign_consumed_ticket DROP COLUMN source_ready;
