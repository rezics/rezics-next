-- migrate:up
ALTER TABLE semantic.identity_scope_forward
  ADD COLUMN directory_reroute boolean DEFAULT false NOT NULL,
  ADD CONSTRAINT identity_scope_directory_reroute_check CHECK (
    NOT directory_reroute OR (original IS NOT NULL AND ticket IS NULL AND sending_known AND directory_home IS NOT NULL)
  );

-- migrate:down
-- A committed reroute may already have released the original directory ticket.
-- Refuse rollback while the Source has yet to take custody of that release.
ALTER TABLE semantic.identity_scope_forward
  ADD CONSTRAINT identity_scope_directory_reroute_down_guard CHECK (NOT directory_reroute);
ALTER TABLE semantic.identity_scope_forward DROP COLUMN directory_reroute;
