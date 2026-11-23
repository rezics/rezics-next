-- migrate:up
CREATE TABLE search.type_collection_rank_build (
  partition_no integer NOT NULL DEFAULT 0 CHECK (partition_no=0),
  physical_target text COLLATE "C" NOT NULL CHECK (octet_length(physical_target) BETWEEN 1 AND 255),
  incarnation text COLLATE "C" NOT NULL CHECK (octet_length(incarnation) BETWEEN 1 AND 128),
  publication_job uuid NOT NULL,
  phase text NOT NULL DEFAULT 'backfill' CHECK (phase IN ('backfill','ready')),
  after_partition integer NOT NULL DEFAULT -1 CHECK (after_partition BETWEEN -1 AND 4095),
  after_subject uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000',
  backfill_complete boolean NOT NULL DEFAULT false,
  release_digest text COLLATE "C",
  PRIMARY KEY (partition_no,physical_target,incarnation),
  CHECK (phase<>'ready' OR (backfill_complete AND release_digest IS NOT NULL))
);

CREATE INDEX identity_writer_type_collection_rank_source
  ON search.identity_writer (physical_target,incarnation,partition_no,original_id)
  WHERE visible_position IS NOT NULL AND source_position IS NOT NULL;

-- migrate:down
DROP INDEX search.identity_writer_type_collection_rank_source;
DROP TABLE search.type_collection_rank_build;
