-- migrate:up
-- The recipient can remove the local bookmark while retaining its imported source identity.
CREATE TABLE library.passage_notebook_import (
  route integer NOT NULL CHECK (route BETWEEN 0 AND 65535),
  account_id uuid NOT NULL,
  source_account_id uuid NOT NULL,
  catalogue_id uuid NOT NULL,
  publication_revision_id uuid NOT NULL,
  source_bookmark_id uuid NOT NULL,
  recipient_bookmark_id uuid NOT NULL,
  PRIMARY KEY (route, account_id, source_account_id, catalogue_id, publication_revision_id, source_bookmark_id),
  CHECK (route = get_byte(uuid_send(account_id), 10) * 256 + get_byte(uuid_send(account_id), 11)),
  CHECK (route = get_byte(uuid_send(recipient_bookmark_id), 10) * 256 + get_byte(uuid_send(recipient_bookmark_id), 11))
);

-- migrate:down
DROP TABLE library.passage_notebook_import;
