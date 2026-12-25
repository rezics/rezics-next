-- migrate:up
-- The owner chooser seeks through manually managed lists only. A type hint has at most
-- 128 characters. Retain one extra character to distinguish longer stored type IDs.
CREATE INDEX collection_destination_kind ON library.collection
  (route, curator_account_id, (coalesce(left(presentation_kind, 129), '') COLLATE "C"), updated_at DESC, collection_id DESC)
  WHERE state = 'active' AND builtin_kind IS NULL AND membership_kind = 'curated';

CREATE INDEX collection_destination_recent ON library.collection
  (route, curator_account_id, updated_at DESC, collection_id DESC)
  WHERE state = 'active' AND builtin_kind IS NULL AND membership_kind = 'curated';

CREATE INDEX collection_destination_title ON library.collection
  (route, curator_account_id, (left(lower(normalize(title, NFKC)), 600) COLLATE "C"), collection_id)
  WHERE state = 'active' AND builtin_kind IS NULL AND membership_kind = 'curated';

-- migrate:down
DROP INDEX library.collection_destination_title;
DROP INDEX library.collection_destination_recent;
DROP INDEX library.collection_destination_kind;
