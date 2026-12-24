-- migrate:up
-- Bound compatibility expansion to 2400 UTF-8 bytes in a btree tuple.
CREATE INDEX collection_curator_title ON library.collection
  (route, curator_account_id, (left(lower(normalize(title, NFKC)), 600) COLLATE "C"), collection_id)
  WHERE state = 'active' AND builtin_kind IS NULL;

-- migrate:down
DROP INDEX library.collection_curator_title;
