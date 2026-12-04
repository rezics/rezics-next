-- migrate:up
CREATE TABLE semantic.book_card_publication (
  route integer NOT NULL,
  subject_id uuid NOT NULL,
  lineage text NOT NULL,
  source_epoch integer NOT NULL CHECK (source_epoch > 0),
  source_position bigint NOT NULL CHECK (source_position > 0),
  published jsonb,
  PRIMARY KEY (route, subject_id),
  FOREIGN KEY (route, subject_id) REFERENCES semantic.subject(route, subject_id) ON DELETE CASCADE,
  CHECK (published IS NULL OR octet_length(published::text) <= 524288)
);

-- Each copied account role has an exact reverse point for bounded erasure.
CREATE TABLE semantic.book_card_publication_account (
  route integer NOT NULL,
  subject_id uuid NOT NULL,
  account_id uuid NOT NULL,
  PRIMARY KEY (route, subject_id, account_id),
  FOREIGN KEY (route, subject_id) REFERENCES semantic.book_card_publication(route, subject_id) ON DELETE CASCADE
);

CREATE INDEX book_card_publication_account_lookup
  ON semantic.book_card_publication_account (account_id, route, subject_id);

-- migrate:down
DROP TABLE semantic.book_card_publication_account;
DROP TABLE semantic.book_card_publication;
