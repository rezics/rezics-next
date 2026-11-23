-- migrate:up
-- Keep the newest writer position for removed Subjects as well as visible Subjects.
CREATE TABLE search.type_collection_rank_settlement (
  partition_no integer NOT NULL DEFAULT 0 CHECK (partition_no=0),
  physical_target text COLLATE "C" NOT NULL CHECK (octet_length(physical_target) BETWEEN 1 AND 255),
  incarnation text COLLATE "C" NOT NULL CHECK (octet_length(incarnation) BETWEEN 1 AND 128),
  subject uuid NOT NULL,
  owner_epoch integer NOT NULL CHECK (owner_epoch>0),
  source_position bigint NOT NULL CHECK (source_position>0),
  PRIMARY KEY (partition_no,physical_target,incarnation,subject)
);

-- migrate:down
DROP TABLE search.type_collection_rank_settlement;
