-- migrate:up
CREATE TABLE library.reading_feedback (
  route integer NOT NULL CHECK (route = get_byte(uuid_send(account_id), 10) * 256 + get_byte(uuid_send(account_id), 11)),
  account_id uuid NOT NULL,
  subject_id uuid NOT NULL,
  revision uuid NOT NULL CHECK (route = get_byte(uuid_send(revision), 10) * 256 + get_byte(uuid_send(revision), 11)),
  feedback jsonb NOT NULL CHECK (jsonb_typeof(feedback) = 'object' AND feedback <> '{}'::jsonb AND octet_length(feedback::text) <= 4096),
  shared boolean NOT NULL,
  creator_credit_id uuid CHECK (creator_credit_id IS NULL OR (shared AND feedback ? 'warnings')),
  PRIMARY KEY (route, account_id, subject_id),
  UNIQUE (route, revision)
);

CREATE TRIGGER native_source_writer AFTER INSERT OR DELETE OR UPDATE ON library.reading_feedback
  FOR EACH ROW EXECUTE FUNCTION library.advance_native_source_fence();

-- A locator alone grants no disclosure. Only an exact, live, shared revision can answer it.
CREATE TABLE library.reading_declaration (
  route integer NOT NULL CHECK (route = get_byte(uuid_send(subject_id), 10) * 256 + get_byte(uuid_send(subject_id), 11)),
  subject_id uuid NOT NULL,
  revision uuid NOT NULL,
  source_partition integer NOT NULL CHECK (source_partition BETWEEN 0 AND 4095),
  source_epoch integer NOT NULL CHECK (source_epoch > 0),
  source_position bigint NOT NULL CHECK (source_position > 0),
  PRIMARY KEY (route, subject_id)
);

ALTER TABLE library.library_archive_merge_item
  DROP CONSTRAINT library_archive_merge_item_section_check,
  ADD CONSTRAINT library_archive_merge_item_section_check CHECK ((section = ANY (ARRAY['entries'::text, 'labels'::text, 'assignments'::text, 'sessions'::text, 'holdings'::text, 'collections'::text, 'collectionPins'::text, 'bangumiUploads'::text, 'bangumiEvidence'::text, 'malImports'::text, 'units'::text, 'history'::text, 'occurrences'::text, 'malEvidence'::text, 'annotations'::text, 'journals'::text, 'provenance'::text, 'vndbUploads'::text, 'vndbEvidence'::text, 'anilistUploads'::text, 'anilistEvidence'::text, 'hostedReading'::text, 'fic'::text, 'readingFeedback'::text, 'readingDays'::text])));

-- migrate:down
ALTER TABLE library.library_archive_merge_item
  DROP CONSTRAINT library_archive_merge_item_section_check,
  ADD CONSTRAINT library_archive_merge_item_section_check CHECK ((section = ANY (ARRAY['entries'::text, 'labels'::text, 'assignments'::text, 'sessions'::text, 'holdings'::text, 'collections'::text, 'collectionPins'::text, 'bangumiUploads'::text, 'bangumiEvidence'::text, 'malImports'::text, 'units'::text, 'history'::text, 'occurrences'::text, 'malEvidence'::text, 'annotations'::text, 'journals'::text, 'provenance'::text, 'vndbUploads'::text, 'vndbEvidence'::text, 'anilistUploads'::text, 'anilistEvidence'::text, 'hostedReading'::text, 'fic'::text, 'readingDays'::text])));
DROP TABLE library.reading_declaration;
DROP TABLE library.reading_feedback;
