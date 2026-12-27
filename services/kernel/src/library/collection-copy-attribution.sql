UPDATE library.collection
SET copied_from_collection_id = :source_id, copy_selection = :selection::jsonb
WHERE route = :route AND collection_id = :id;
