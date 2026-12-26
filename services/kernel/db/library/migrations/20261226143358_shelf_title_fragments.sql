-- migrate:up
-- The next policy rebuilds every key under the same replacement and erasure fences as title order.
ALTER TABLE library.shelf_title_key
  ADD COLUMN normalized_title text NOT NULL DEFAULT '',
  ADD COLUMN fragments text[] NOT NULL DEFAULT '{}';
ALTER TABLE library.shelf_title_key
  ALTER COLUMN normalized_title DROP DEFAULT,
  ALTER COLUMN fragments DROP DEFAULT;

CREATE INDEX shelf_title_fragments ON library.shelf_title_key USING gin (fragments) WHERE NOT missing;

-- migrate:down
DROP INDEX library.shelf_title_fragments;
ALTER TABLE library.shelf_title_key DROP COLUMN fragments, DROP COLUMN normalized_title;
