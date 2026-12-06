SELECT realm_id
FROM content.publication_policy
WHERE route = :route::integer AND board_id = :id::uuid;
