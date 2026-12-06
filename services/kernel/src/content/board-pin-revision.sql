SELECT pin_revision::text AS pin_revision
FROM content.publication_policy
WHERE route = :route::integer AND board_id = :board_id::uuid;
