-- migrate:up
CREATE TABLE library.identity_scope_label_absence (
  route integer NOT NULL,
  collection_id uuid NOT NULL,
  generation uuid NOT NULL,
  canonical_subject_id uuid NOT NULL,
  stored_subject_id uuid NOT NULL,
  label_id uuid NOT NULL,
  PRIMARY KEY (route, collection_id, generation, canonical_subject_id, stored_subject_id, label_id),
  CONSTRAINT identity_scope_label_absence_generation_fkey FOREIGN KEY (route, collection_id, generation)
    REFERENCES library.canonical_source_generation(route, collection_id, generation)
);

-- migrate:down
DROP TABLE library.identity_scope_label_absence;
