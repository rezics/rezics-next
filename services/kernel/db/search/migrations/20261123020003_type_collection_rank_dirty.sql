-- migrate:up
CREATE TABLE search.type_collection_rank_dirty (
  partition_no integer NOT NULL,
  physical_target text COLLATE "C" NOT NULL CHECK (octet_length(physical_target) BETWEEN 1 AND 255),
  incarnation text COLLATE "C" NOT NULL CHECK (octet_length(incarnation) BETWEEN 1 AND 128),
  subject uuid NOT NULL,
  owner_epoch integer NOT NULL CHECK (owner_epoch>0),
  source_position bigint NOT NULL CHECK (source_position>0),
  rank jsonb CHECK (jsonb_typeof(rank)='object' AND octet_length(rank::text)<=8192),
  CHECK (partition_no=((get_byte(uuid_send(subject),10)*256+get_byte(uuid_send(subject),11)) >> 4)),
  PRIMARY KEY(partition_no,physical_target,incarnation,subject)
);
CREATE INDEX type_collection_rank_dirty_target ON search.type_collection_rank_dirty
  (physical_target,incarnation,partition_no,subject);

-- migrate:down
DROP TABLE search.type_collection_rank_dirty;
