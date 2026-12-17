-- migrate:up
ALTER TABLE commerce.test_asset_listing ADD COLUMN sale jsonb;

-- Drafts always stay private to their named participants and local operator.
CREATE TABLE commerce.test_asset_submission (
  book_id text NOT NULL CHECK (book_id LIKE 'test:%'),
  submission_id uuid NOT NULL,
  owner_id uuid NOT NULL,
  proposal jsonb NOT NULL,
  stamp text NOT NULL,
  creators uuid[] NOT NULL,
  accepted uuid[] NOT NULL,
  capacity bigint NOT NULL CHECK (capacity > 0),
  received bigint NOT NULL DEFAULT 0 CHECK (received BETWEEN 0 AND capacity),
  withdrawn boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (book_id, submission_id)
);
CREATE INDEX test_asset_submission_owner ON commerce.test_asset_submission (book_id, owner_id);
CREATE INDEX test_asset_submission_creators ON commerce.test_asset_submission USING gin (creators);
CREATE TABLE commerce.test_asset_upload (
  book_id text NOT NULL,
  submission_id uuid NOT NULL,
  sha256 text NOT NULL,
  byte_offset bigint NOT NULL CHECK (byte_offset >= 0),
  body bytea NOT NULL CHECK (octet_length(body) BETWEEN 1 AND 262144),
  PRIMARY KEY (book_id, submission_id, sha256, byte_offset),
  FOREIGN KEY (book_id, submission_id) REFERENCES commerce.test_asset_submission
);

-- migrate:down
DROP TABLE commerce.test_asset_upload;
DROP TABLE commerce.test_asset_submission;
ALTER TABLE commerce.test_asset_listing DROP COLUMN sale;
