-- migrate:up
ALTER TABLE library.identity_scope_plan
  ADD COLUMN foreign_readback jsonb,
  ADD CONSTRAINT identity_scope_plan_foreign_readback_check CHECK (
    foreign_readback IS NULL OR (
      octet_length(foreign_readback::text) <= 2048 AND
      jsonb_typeof(foreign_readback) = 'object' AND
      foreign_readback ?& ARRAY['state', 'frontier'] AND
      foreign_readback->>'state' IN ('replaying', 'matched', 'mismatch')
    )
  );

-- migrate:down
ALTER TABLE library.identity_scope_plan DROP COLUMN foreign_readback;
