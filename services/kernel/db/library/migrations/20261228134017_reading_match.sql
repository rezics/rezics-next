-- migrate:up
-- A withdrawn choice retains its revision to reject delayed, previously unseen opt-ins.
CREATE TABLE library.reading_match (
  route integer NOT NULL CHECK (route BETWEEN 0 AND 65535),
  account_id uuid NOT NULL,
  subject_id uuid NOT NULL,
  seeking boolean NOT NULL,
  listing_id uuid NOT NULL DEFAULT gen_random_uuid(),
  revision bigint NOT NULL CHECK (revision > 0),
  CHECK (route = get_byte(uuid_send(account_id), 10) * 256 + get_byte(uuid_send(account_id), 11)),
  PRIMARY KEY (route, account_id, subject_id)
);
CREATE UNIQUE INDEX reading_match_book ON library.reading_match (subject_id, listing_id) WHERE seeking;
CREATE INDEX reading_match_owner ON library.reading_match (route, account_id, subject_id) WHERE seeking;

-- migrate:down
DROP TABLE library.reading_match;
