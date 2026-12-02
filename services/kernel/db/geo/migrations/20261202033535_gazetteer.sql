-- migrate:up

CREATE SCHEMA IF NOT EXISTS geo;

CREATE TABLE geo.gazetteer_candidate (
  candidate_id uuid PRIMARY KEY,
  subject_id uuid NOT NULL,
  source text NOT NULL,
  external_id text NOT NULL,
  record_revision bigint NOT NULL CHECK (record_revision > 0),
  digest text NOT NULL,
  snapshot jsonb NOT NULL,
  UNIQUE (subject_id, source, external_id, record_revision, digest)
);

CREATE TABLE geo.gazetteer_version (
  version_id uuid PRIMARY KEY,
  subject_id uuid NOT NULL,
  candidate_id uuid NOT NULL REFERENCES geo.gazetteer_candidate(candidate_id),
  previous_version_id uuid REFERENCES geo.gazetteer_version(version_id),
  generation bigint NOT NULL CHECK (generation > 0),
  selected_at timestamptz NOT NULL,
  parents uuid[] NOT NULL,
  geometry_version_id uuid,
  parent_claims jsonb NOT NULL,
  geometry_claim_id text
);

CREATE TABLE geo.gazetteer_head (
  subject_id uuid PRIMARY KEY,
  version_id uuid NOT NULL REFERENCES geo.gazetteer_version(version_id),
  generation bigint NOT NULL CHECK (generation > 0),
  retirement jsonb,
  retirement_id uuid,
  CHECK ((retirement IS NULL) = (retirement_id IS NULL))
);

CREATE TABLE geo.gazetteer_correspondence (
  source text NOT NULL,
  external_id text NOT NULL,
  subject_id uuid NOT NULL,
  version_id uuid NOT NULL REFERENCES geo.gazetteer_version(version_id),
  record_revision bigint NOT NULL,
  digest text NOT NULL,
  retirement jsonb,
  PRIMARY KEY (source, external_id)
);

CREATE TABLE geo.gazetteer_search (
  subject_id uuid NOT NULL REFERENCES geo.gazetteer_head(subject_id),
  search_key text COLLATE "C" NOT NULL,
  match_kind smallint NOT NULL CHECK (match_kind BETWEEN 0 AND 3),
  postal_key text COLLATE "C",
  PRIMARY KEY (subject_id, search_key)
);

CREATE INDEX gazetteer_search_prefix
  ON geo.gazetteer_search (search_key, subject_id) INCLUDE (match_kind);
CREATE INDEX gazetteer_search_postal_prefix
  ON geo.gazetteer_search (postal_key, search_key, subject_id) INCLUDE (match_kind)
  WHERE postal_key IS NOT NULL;

CREATE TABLE geo.gazetteer_search_parent (
  parent_id uuid NOT NULL,
  subject_id uuid NOT NULL REFERENCES geo.gazetteer_head(subject_id),
  search_key text COLLATE "C" NOT NULL,
  match_kind smallint NOT NULL CHECK (match_kind BETWEEN 0 AND 3),
  postal_key text COLLATE "C",
  PRIMARY KEY (parent_id, search_key, subject_id)
);

CREATE INDEX gazetteer_search_parent_cleanup ON geo.gazetteer_search_parent (subject_id);
CREATE INDEX gazetteer_search_parent_postal_prefix
  ON geo.gazetteer_search_parent (parent_id, postal_key, search_key, subject_id) INCLUDE (match_kind)
  WHERE postal_key IS NOT NULL;

CREATE TABLE geo.gazetteer_retirement (
  retirement_id uuid PRIMARY KEY,
  subject_id uuid NOT NULL,
  version_id uuid NOT NULL REFERENCES geo.gazetteer_version(version_id),
  transition jsonb NOT NULL
);

-- migrate:down

DROP TABLE geo.gazetteer_retirement;
DROP TABLE geo.gazetteer_search_parent;
DROP TABLE geo.gazetteer_search;
DROP TABLE geo.gazetteer_correspondence;
DROP TABLE geo.gazetteer_head;
DROP TABLE geo.gazetteer_version;
DROP TABLE geo.gazetteer_candidate;
