SELECT watch_id
FROM content.publication_watch
WHERE route = :route::integer AND watcher_account_id = :owner::uuid
  AND board_id = :board_id::uuid AND watch_id = :watch_id::uuid AND watching
  AND choice_id IS NOT DISTINCT FROM :choice_id::nullable(uuid)
  AND created_at < :published_at::timestamptz
LIMIT 1 FOR KEY SHARE;
