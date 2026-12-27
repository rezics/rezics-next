SELECT watching, revision, choice_id
FROM content.publication_watch
WHERE route = :route::integer AND watcher_account_id = :owner::uuid AND board_id = :board::uuid
LIMIT 1 FOR UPDATE;
