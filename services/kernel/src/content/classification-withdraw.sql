DELETE FROM content.publication_policy_classification
WHERE route = :route::integer AND board_id = :board_id::uuid AND thread_id = :thread_id::uuid;
