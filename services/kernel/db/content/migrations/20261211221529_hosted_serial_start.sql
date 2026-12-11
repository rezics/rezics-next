-- migrate:up
-- Each in-flight stage can propose one start per language. Only its activation
-- makes that proposal evidence. Later publications retain the first witness.
CREATE TABLE content.hosted_serial_start (
  route integer NOT NULL,
  catalogue_id uuid NOT NULL,
  language text COLLATE "C" NOT NULL,
  set_id uuid NOT NULL,
  occurrence_id uuid NOT NULL,
  publication_id uuid,
  PRIMARY KEY (route,catalogue_id,language,set_id),
  CONSTRAINT hosted_serial_start_release_fk FOREIGN KEY (route,catalogue_id,set_id,language,occurrence_id)
    REFERENCES content.hosted_chapter_release(route,catalogue_id,set_id,language,occurrence_id) ON DELETE CASCADE,
  CONSTRAINT hosted_serial_start_publication_fk FOREIGN KEY (route,catalogue_id,publication_id)
    REFERENCES content.hosted_version_revision(route,catalogue_id,revision_id)
);

-- migrate:down
DROP TABLE content.hosted_serial_start;
