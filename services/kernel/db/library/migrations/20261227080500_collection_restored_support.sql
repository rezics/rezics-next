-- migrate:up
CREATE INDEX collection_source_output_member_restored ON library.collection_source_output_member
  (route, collection_id, generation, original_subject_id) WHERE original_subject_id IS NOT NULL;

-- migrate:down
DROP INDEX library.collection_source_output_member_restored;
