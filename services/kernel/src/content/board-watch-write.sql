INSERT INTO content.publication_watch
  (route, watcher_account_id, board_id, watch_id, watching, revision, created_at, choice_id)
VALUES (:route::integer, :owner::uuid, :board::uuid, :watch_id::uuid, :watching::boolean,
        :expected::integer + 1, :created_at::timestamptz, :choice::nullable(uuid))
ON CONFLICT (route, watcher_account_id, board_id) DO UPDATE
SET watching = EXCLUDED.watching, revision = EXCLUDED.revision, choice_id = EXCLUDED.choice_id,
    watch_id = CASE WHEN EXCLUDED.watching THEN EXCLUDED.watch_id ELSE publication_watch.watch_id END,
    created_at = CASE WHEN EXCLUDED.watching THEN EXCLUDED.created_at ELSE publication_watch.created_at END
WHERE publication_watch.revision = :expected::integer
RETURNING revision;
