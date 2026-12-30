-- migrate:up
-- An approval is single-use, even after it leaves the operator's inventory.
CREATE TABLE commerce.test_book_giveaway (
  book_id text NOT NULL CHECK (book_id LIKE 'test:%'),
  giveaway_id text NOT NULL,
  approval text NOT NULL,
  review text NOT NULL,
  terms text NOT NULL,
  copies integer NOT NULL CHECK (copies BETWEEN 1 AND 100),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL CHECK (ends_at > starts_at),
  entries integer NOT NULL DEFAULT 0 CHECK (entries >= 0),
  drawn_at timestamptz,
  winners uuid[] NOT NULL DEFAULT '{}',
  claimed integer NOT NULL DEFAULT 0 CHECK (claimed BETWEEN 0 AND cardinality(winners)),
  CHECK ((drawn_at IS NULL AND cardinality(winners) = 0)
      OR (drawn_at IS NOT NULL AND drawn_at >= ends_at AND cardinality(winners) = least(entries,copies))),
  PRIMARY KEY (book_id, giveaway_id)
);

CREATE TABLE commerce.test_book_entry (
  book_id text NOT NULL,
  giveaway_id text NOT NULL,
  reader_id uuid NOT NULL,
  ticket uuid NOT NULL,
  slot integer NOT NULL CHECK (slot > 0),
  claimed_at timestamptz,
  PRIMARY KEY (book_id, giveaway_id, reader_id),
  FOREIGN KEY (book_id, giveaway_id) REFERENCES commerce.test_book_giveaway,
  UNIQUE (book_id, giveaway_id, slot),
  UNIQUE (book_id, giveaway_id, ticket)
);

CREATE TABLE commerce.test_book_command (
  book_id text NOT NULL,
  account_id uuid NOT NULL,
  operation text NOT NULL,
  intent text NOT NULL,
  PRIMARY KEY (book_id, account_id, operation)
);

CREATE TRIGGER erasure_capture_test_book_command AFTER INSERT OR UPDATE OF account_id, book_id, operation ON commerce.test_book_command
    FOR EACH ROW EXECUTE FUNCTION commerce.capture_erasure_roles();

CREATE TRIGGER erasure_capture_test_book_entry AFTER INSERT OR UPDATE OF reader_id, book_id, giveaway_id ON commerce.test_book_entry
    FOR EACH ROW EXECUTE FUNCTION commerce.capture_erasure_roles();

-- migrate:down
DROP TABLE commerce.test_book_command, commerce.test_book_entry, commerce.test_book_giveaway;
