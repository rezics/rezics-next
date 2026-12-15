-- migrate:up
-- A turn identifies a scheduler handoff. The native barrier, receipts and
-- progress remain the only evidence of work performed.
ALTER TABLE access.erasure
  ADD COLUMN dispatch_turn bigint NOT NULL DEFAULT 0 CHECK (dispatch_turn >= 0);
ALTER TABLE access.erasure_native_progress
  ADD COLUMN dispatch_turn bigint NOT NULL DEFAULT 0 CHECK (dispatch_turn >= 0);

-- migrate:down
ALTER TABLE access.erasure_native_progress DROP COLUMN dispatch_turn;
ALTER TABLE access.erasure DROP COLUMN dispatch_turn;
