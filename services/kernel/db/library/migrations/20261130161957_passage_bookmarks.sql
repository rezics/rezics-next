-- migrate:up
CREATE TABLE library.passage_bookmark_set (
  route integer NOT NULL CHECK (route BETWEEN 0 AND 65535),
  account_id uuid NOT NULL,
  catalogue_id uuid NOT NULL,
  publication_revision_id uuid NOT NULL,
  bookmarks jsonb NOT NULL CHECK (
    CASE WHEN jsonb_typeof(bookmarks) = 'array'
      THEN jsonb_array_length(bookmarks) BETWEEN 1 AND 32
      ELSE false END
  ),
  PRIMARY KEY (route, account_id, catalogue_id, publication_revision_id),
  CHECK (route = get_byte(uuid_send(account_id), 10) * 256 + get_byte(uuid_send(account_id), 11))
);

-- migrate:down
DROP TABLE library.passage_bookmark_set;
