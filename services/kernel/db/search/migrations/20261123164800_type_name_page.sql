-- migrate:up
CREATE INDEX type_collection_rank_name_page ON search.type_collection_rank_key
  (partition_no,physical_target,incarnation,subject_type,name_key,subject) INCLUDE (security_revision);

-- migrate:down
DROP INDEX search.type_collection_rank_name_page;
