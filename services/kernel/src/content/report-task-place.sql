SELECT realm_id, purpose FROM content.publication_policy
WHERE route = :route::integer AND board_id = :board_id::uuid AND visibility = 'published';
