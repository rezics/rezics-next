-- migrate:up
-- Only an explicit decision creates a row. The Book writer serializes it
-- with replacement, withdrawal and terminal disposition of the opening.
CREATE TABLE content.manuscript_discovery (
  route integer NOT NULL,
  catalogue_id uuid NOT NULL,
  revision_id uuid NOT NULL,
  decision_id uuid NOT NULL,
  title_key bytea CHECK (octet_length(title_key)=32),
  PRIMARY KEY (route,catalogue_id),
  CHECK (route=get_byte(uuid_send(catalogue_id),10)*256+get_byte(uuid_send(catalogue_id),11)),
  CHECK (route=get_byte(uuid_send(revision_id),10)*256+get_byte(uuid_send(revision_id),11))
);

-- A decision can be retired only once. Its tombstone retains neither the
-- title key nor the Book identity. A new consent always has a fresh ID.
CREATE TABLE content.manuscript_discovery_candidate (
  route integer NOT NULL,
  decision_id uuid NOT NULL,
  title_key bytea CHECK (octet_length(title_key)=32),
  catalogue_id uuid,
  PRIMARY KEY (route,decision_id),
  CHECK (route=get_byte(uuid_send(decision_id),10)*256+get_byte(uuid_send(decision_id),11)),
  CHECK ((title_key IS NULL)=(catalogue_id IS NULL))
);
CREATE INDEX manuscript_discovery_page ON content.manuscript_discovery_candidate
  (route,title_key,decision_id) WHERE title_key IS NOT NULL;

-- migrate:down
DROP TABLE content.manuscript_discovery_candidate;
DROP TABLE content.manuscript_discovery;
