-- migrate:up
-- Existing scans and ready orders have no reverse registration. The new
-- reader refuses them immediately. Normal due work drains them in pages.
ALTER TABLE library.collection_title_index
  DROP COLUMN lineage, DROP COLUMN stamp,
  ADD COLUMN publication uuid,
  ADD UNIQUE (build);

CREATE TABLE library.collection_title_interest (
  subject uuid NOT NULL,
  build uuid NOT NULL REFERENCES library.collection_title_index (build),
  terminal uuid NOT NULL,
  dirty bigint CHECK (dirty > 0),
  PRIMARY KEY (subject, build)
);
CREATE INDEX collection_title_interest_build ON library.collection_title_interest (build, subject);
CREATE INDEX collection_title_dirty ON library.collection_title_interest (build, dirty, subject) WHERE dirty IS NOT NULL;

-- The in-flight cursor is for one bounded, already observed change.
-- Its immutable ceiling survives overwrites of the original marker.
CREATE TABLE library.collection_title_publication (
  singleton boolean PRIMARY KEY CHECK (singleton),
  epoch uuid NOT NULL,
  version bigint NOT NULL,
  lineage text NOT NULL CHECK (octet_length(lineage) = 64),
  stamp bigint NOT NULL CHECK (stamp > 0),
  pending_subject uuid,
  pending_stamp bigint,
  pending_through bigint,
  resume_build uuid,
  CONSTRAINT collection_title_publication_cursor CHECK (num_nonnulls(pending_subject,pending_stamp,pending_through,resume_build) IN (0,4)),
  CONSTRAINT collection_title_publication_progress CHECK (stamp <= pending_through AND pending_through <= pending_stamp)
);

-- migrate:down
-- No per-list change proof can be reconstructed from a partial fan-out.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM library.collection_title_index) THEN
    RAISE EXCEPTION 'Drain shared title orders before removing the shared publication';
  END IF;
END $$;
DROP TABLE library.collection_title_publication;
DROP TABLE library.collection_title_interest;
ALTER TABLE library.collection_title_index
  DROP CONSTRAINT collection_title_index_build_key,
  DROP COLUMN publication,
  ADD COLUMN lineage text CHECK (octet_length(lineage) = 64),
  ADD COLUMN stamp bigint CHECK (stamp > 0),
  ADD CHECK (state IN ('pending','drain') OR (format IS NOT NULL AND lineage IS NOT NULL AND stamp IS NOT NULL));
