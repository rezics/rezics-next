-- migrate:up

CREATE TABLE geo.gazetteer_boundary_candidate (
  candidate_id uuid PRIMARY KEY,
  subject_id uuid NOT NULL,
  snapshot jsonb NOT NULL
);

CREATE TABLE geo.gazetteer_boundary_binding (
  source text NOT NULL,
  external_id text NOT NULL,
  wikidata_id text NOT NULL,
  record_revision text NOT NULL,
  digest text NOT NULL,
  PRIMARY KEY (source, external_id)
);

ALTER TABLE geo.gazetteer_version
  ADD COLUMN boundary_candidate_id uuid REFERENCES geo.gazetteer_boundary_candidate(candidate_id),
  ADD CONSTRAINT gazetteer_version_selected_geometry CHECK (
    (num_nonnulls(geometry_claim_id, boundary_candidate_id) = 0 AND geometry_version_id IS NULL)
    OR (num_nonnulls(geometry_claim_id, boundary_candidate_id) = 1 AND geometry_version_id IS NOT NULL
        AND geometry_version_id = version_id)
  );

CREATE INDEX gazetteer_search_parent_subject ON geo.gazetteer_search_parent (parent_id, subject_id);

-- migrate:down

DROP INDEX geo.gazetteer_search_parent_subject;

ALTER TABLE geo.gazetteer_version DROP CONSTRAINT gazetteer_version_selected_geometry, DROP COLUMN boundary_candidate_id;
DROP TABLE geo.gazetteer_boundary_binding;
DROP TABLE geo.gazetteer_boundary_candidate;
