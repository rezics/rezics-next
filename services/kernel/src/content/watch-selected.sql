SELECT thread_id
FROM content.thread_watch
WHERE route = :route::integer
  AND thread_id = ANY(:thread_ids::uuid[])
  AND watcher_account_id = :watcher_account_id::uuid
