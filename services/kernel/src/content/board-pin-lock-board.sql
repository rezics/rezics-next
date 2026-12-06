SELECT board_id
FROM content.publication_policy
WHERE route = :route::integer AND board_id = :board_id::uuid
FOR UPDATE;
