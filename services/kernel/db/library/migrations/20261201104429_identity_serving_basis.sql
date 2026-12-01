-- migrate:up
ALTER TABLE library.canonical_source_generation
  ADD COLUMN serving_basis jsonb,
  ADD CONSTRAINT canonical_source_identity_serving_basis CHECK (
    serving_basis IS NULL OR (
      octet_length(serving_basis::text) <= 4096 AND jsonb_typeof(serving_basis) = 'object'
      AND logical_owner_id IS NOT NULL AND basis ? 'identityPlan' AND state = 'complete'
      AND source_exhausted AND driver = 'done' AND query_capture_id IS NOT NULL
    )
  );

-- migrate:down
ALTER TABLE library.canonical_source_generation DROP COLUMN serving_basis;
