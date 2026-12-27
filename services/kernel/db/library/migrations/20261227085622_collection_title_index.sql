-- migrate:up
-- A derived order may be withdrawn independently of the native generation and its custody.
CREATE TABLE library.collection_title_index (
  route integer NOT NULL,
  collection_id uuid NOT NULL,
  owner_account_id uuid NOT NULL,
  generation uuid NOT NULL,
  basis text NOT NULL CHECK (octet_length(basis) = 64),
  build uuid NOT NULL,
  state text NOT NULL CHECK (state IN ('pending','scan','repair','ready','drain')),
  format text CHECK (octet_length(format) = 64),
  lineage text CHECK (octet_length(lineage) = 64),
  stamp bigint CHECK (stamp > 0),
  revision bigint NOT NULL DEFAULT 0,
  version bigint NOT NULL DEFAULT 0,
  frontier text CHECK (octet_length(frontier) <= 2048),
  due_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (route,collection_id),
  UNIQUE (route,collection_id,build),
  FOREIGN KEY (route,collection_id) REFERENCES library.collection (route,collection_id),
  CHECK (state IN ('pending','drain') OR (format IS NOT NULL AND lineage IS NOT NULL AND stamp IS NOT NULL))
);
CREATE INDEX collection_title_due ON library.collection_title_index (due_at, route, collection_id);
CREATE INDEX collection_title_owner ON library.collection_title_index (route, owner_account_id, collection_id);

CREATE TABLE library.collection_title_key (
  route integer NOT NULL,
  collection_id uuid NOT NULL,
  build uuid NOT NULL,
  terminal uuid NOT NULL,
  name_key bytea NOT NULL CHECK (octet_length(name_key) BETWEEN 1 AND 1537),
  PRIMARY KEY (route,collection_id,build,terminal),
  FOREIGN KEY (route,collection_id,build) REFERENCES library.collection_title_index (route,collection_id,build)
);
CREATE INDEX collection_title_order ON library.collection_title_key (route, collection_id, build, name_key, terminal);

-- migrate:down
DROP TABLE library.collection_title_key;
DROP TABLE library.collection_title_index;
