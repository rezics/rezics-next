-- migrate:up
CREATE SEQUENCE search.type_collection_rank_revision AS bigint;
-- The publisher advances each affected type with revision=DEFAULT in the key-change transaction.
-- A newly created or withdrawn type has no complete population until the publisher proves readiness.
CREATE TABLE search.type_collection_rank_publication (
  partition_no integer NOT NULL DEFAULT 0 CHECK (partition_no=0),
  physical_target text COLLATE "C" NOT NULL CHECK (octet_length(physical_target) BETWEEN 1 AND 255),
  incarnation text COLLATE "C" NOT NULL CHECK (octet_length(incarnation) BETWEEN 1 AND 128),
  subject_type text COLLATE "C" NOT NULL CHECK (octet_length(subject_type) BETWEEN 1 AND 512),
  revision bigint NOT NULL DEFAULT nextval('search.type_collection_rank_revision') CHECK (revision>0),
  ready boolean NOT NULL DEFAULT false,
  PRIMARY KEY (partition_no,physical_target,incarnation,subject_type)
);
ALTER SEQUENCE search.type_collection_rank_revision OWNED BY search.type_collection_rank_publication.revision;

-- One actual native type per Subject in a physical generation. Zero counts remain searchable.
CREATE TABLE search.type_collection_rank_key (
  partition_no integer NOT NULL DEFAULT 0,
  physical_target text COLLATE "C" NOT NULL,
  incarnation text COLLATE "C" NOT NULL,
  subject uuid NOT NULL,
  subject_type text COLLATE "C" NOT NULL,
  count_key integer NOT NULL CHECK (count_key BETWEEN -2147483647 AND 0),
  name_key bytea NOT NULL CHECK (
    name_key=decode('7a','hex') OR (octet_length(name_key) BETWEEN 1 AND 1537 AND get_byte(name_key,0)=115)
  ),
  security_revision bigint NOT NULL CHECK (security_revision BETWEEN 0 AND 9007199254740991),
  PRIMARY KEY (partition_no,physical_target,incarnation,subject),
  FOREIGN KEY (partition_no,physical_target,incarnation,subject_type)
    REFERENCES search.type_collection_rank_publication
);
CREATE INDEX type_collection_rank_page ON search.type_collection_rank_key
  (partition_no,physical_target,incarnation,subject_type,count_key,name_key,subject) INCLUDE (security_revision);

-- migrate:down
DROP TABLE search.type_collection_rank_key;
DROP TABLE search.type_collection_rank_publication;
