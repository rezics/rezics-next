-- A later first registration starts at a fresh cut. A racing build bound
-- to this discarded epoch cannot serve or settle under its replacement.
DELETE FROM library.collection_title_publication
WHERE singleton AND epoch=:epoch::uuid AND version=:version::text::bigint
  AND NOT EXISTS(SELECT 1 FROM library.collection_title_index);
