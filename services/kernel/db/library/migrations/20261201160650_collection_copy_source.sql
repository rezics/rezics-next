-- migrate:up
ALTER TABLE library.collection
  ADD COLUMN copied_from_collection_id uuid,
  ADD CONSTRAINT collection_copy_source_check CHECK (
    copied_from_collection_id IS NULL OR
    (membership_kind = 'curated' AND curator_account_id IS NOT NULL AND copied_from_collection_id <> collection_id)
  );

-- migrate:down
ALTER TABLE library.collection
  DROP CONSTRAINT collection_copy_source_check,
  DROP COLUMN copied_from_collection_id;
