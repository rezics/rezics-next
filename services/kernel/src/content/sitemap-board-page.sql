SELECT board_id
FROM content.publication_policy
WHERE (route, board_id) > (:route::integer, :board_id::uuid)
ORDER BY route, board_id
LIMIT :limit::integer;
