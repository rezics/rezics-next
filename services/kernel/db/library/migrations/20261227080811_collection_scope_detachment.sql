-- migrate:up
-- Keep the historical key available to exact release retries and owner erasure.
ALTER TABLE library.canonical_source_scope
  ADD COLUMN detached boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT canonical_source_scope_detached_check CHECK (
    NOT detached OR (logical_owner_id IS NULL AND identity->>'scope' IS NOT DISTINCT FROM 'curated')
  );

CREATE INDEX canonical_source_scope_active
  ON library.canonical_source_scope (route, collection_id, source_fence) WHERE NOT detached;

-- migrate:down
-- Never re-admit a historical binding as a live slot.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM library.canonical_source_scope WHERE detached) THEN
    RAISE EXCEPTION 'Retained Collection scopes require detachment support';
  END IF;
END $$;
DROP INDEX library.canonical_source_scope_active;
ALTER TABLE library.canonical_source_scope DROP COLUMN detached;
