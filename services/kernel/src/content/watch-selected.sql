-- A hot thread can have many watchers and an active viewer many threads.
-- A closed one-key range follows the unique identity order for each selected
-- ID, even when a custom array plan prefers either crowded prefix.
WITH viewer AS (
  SELECT :route::integer AS route, :watcher_account_id::uuid AS account_id
)
SELECT matched.thread_id
FROM viewer
CROSS JOIN unnest(:thread_ids::uuid[]) AS selected(thread_id)
CROSS JOIN LATERAL (
  SELECT edge.thread_id
  FROM content.thread_watch AS edge
  WHERE ROW(edge.route, edge.thread_id, edge.watcher_account_id)
        >= ROW(viewer.route, selected.thread_id, viewer.account_id)
    AND ROW(edge.route, edge.thread_id, edge.watcher_account_id)
        <= ROW(viewer.route, selected.thread_id, viewer.account_id)
  ORDER BY edge.route, edge.thread_id, edge.watcher_account_id
  LIMIT 1
) AS matched;
