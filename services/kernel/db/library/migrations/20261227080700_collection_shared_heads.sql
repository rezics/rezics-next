-- migrate:up
CREATE INDEX collection_shared_heads ON library.collection (updated_at, route, collection_id)
  WHERE state = 'active' AND membership_kind = 'curated' AND builtin_kind IS NULL
    AND curator_account_id IS NOT NULL AND visibility IN ('public', 'unlisted');

-- migrate:down
DROP INDEX library.collection_shared_heads;
