-- migrate:up
-- A full publication builds a fresh ordered set. Point publications extend it.
-- An unbound clock is relative to a prepared set's first committed activation.
CREATE TABLE content.hosted_chapter_release (
  route integer NOT NULL,
  catalogue_id uuid NOT NULL,
  set_id uuid NOT NULL,
  occurrence_id uuid NOT NULL,
  language text COLLATE "C" NOT NULL CHECK (length(language) <= 63),
  first_publication_id uuid,
  released_at timestamptz CHECK (isfinite(released_at)),
  candidate_generation_id uuid,
  candidate_sequence bigint,
  namespace_id uuid,
  PRIMARY KEY (route,catalogue_id,set_id,language,occurrence_id),
  CONSTRAINT hosted_release_occurrence_fk FOREIGN KEY (route,catalogue_id,occurrence_id)
    REFERENCES content.hosted_occurrence(route,catalogue_id,occurrence_id),
  CONSTRAINT hosted_release_publication_fk FOREIGN KEY (route,catalogue_id,first_publication_id)
    REFERENCES content.hosted_version_revision(route,catalogue_id,revision_id),
  -- Abandoned proposals retire with the candidate or language page that supplied the key.
  CONSTRAINT hosted_release_candidate_fk FOREIGN KEY
    (route,catalogue_id,candidate_generation_id,occurrence_id,candidate_sequence)
    REFERENCES content.hosted_occurrence_state_version(route,catalogue_id,generation_id,occurrence_id,sequence)
    ON DELETE CASCADE,
  CONSTRAINT hosted_release_language_fk FOREIGN KEY (route,catalogue_id,namespace_id,occurrence_id,language)
    REFERENCES content.hosted_chapter_language_snapshot(route,catalogue_id,namespace_id,occurrence_id,language)
    ON DELETE CASCADE,
  CHECK ((released_at IS NULL) = (first_publication_id IS NULL)),
  CHECK ((candidate_generation_id IS NULL) = (candidate_sequence IS NULL)),
  CHECK (released_at IS NOT NULL OR candidate_generation_id IS NOT NULL OR namespace_id IS NOT NULL)
);
CREATE INDEX hosted_release_first ON content.hosted_chapter_release
  (route,catalogue_id,occurrence_id,language,released_at);
CREATE INDEX hosted_release_order ON content.hosted_chapter_release
  (route,catalogue_id,set_id,language,released_at DESC,occurrence_id DESC);
CREATE INDEX hosted_release_candidate ON content.hosted_chapter_release
  (route,catalogue_id,candidate_generation_id,occurrence_id,candidate_sequence)
  WHERE candidate_generation_id IS NOT NULL;
CREATE INDEX hosted_release_language ON content.hosted_chapter_release
  (route,catalogue_id,namespace_id,occurrence_id,language)
  WHERE namespace_id IS NOT NULL;

-- migrate:down
DROP TABLE content.hosted_chapter_release;
