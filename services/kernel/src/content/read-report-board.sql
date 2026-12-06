SELECT board_id, visibility, security_revision::text
FROM content.publication_policy WHERE route = :route::integer AND board_id = :id::uuid;
