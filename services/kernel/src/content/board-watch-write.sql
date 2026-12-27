-- Keep the same watch and enrollment times where the old and new selections overlap.
-- Removed keys and new keys are disjoint. All writes share the account command transaction.
WITH changed AS (
  INSERT INTO content.publication_watch
    (route, watcher_account_id, board_id, watch_id, watching, revision, created_at, choice_ids)
  VALUES (:route::integer, :owner::uuid, :board::uuid, :watch_id::uuid, :watching::boolean,
          :expected::integer + 1, :created_at::timestamptz, :choices::uuid[])
  ON CONFLICT (route, watcher_account_id, board_id) DO UPDATE
  SET watching = EXCLUDED.watching, revision = EXCLUDED.revision, choice_ids = EXCLUDED.choice_ids,
      watch_id = CASE WHEN NOT EXCLUDED.watching OR publication_watch.choice_ids && EXCLUDED.choice_ids
                      THEN publication_watch.watch_id ELSE EXCLUDED.watch_id END,
      created_at = CASE WHEN NOT EXCLUDED.watching OR publication_watch.choice_ids && EXCLUDED.choice_ids
                        THEN publication_watch.created_at ELSE EXCLUDED.created_at END
  WHERE publication_watch.revision = :expected::integer
  RETURNING route, watcher_account_id, board_id, watch_id, choice_ids, revision
), removed AS (
  DELETE FROM content.publication_watch_choice c
  USING changed w
  WHERE (c.route, c.watcher_account_id, c.board_id) = (w.route, w.watcher_account_id, w.board_id)
    AND NOT (c.choice_id = ANY(w.choice_ids))
), added AS (
  INSERT INTO content.publication_watch_choice
    (route, watcher_account_id, board_id, choice_id, watch_id, enrolled_at)
  SELECT w.route, w.watcher_account_id, w.board_id, selected.id, w.watch_id, :created_at::timestamptz
  FROM changed w CROSS JOIN LATERAL unnest(w.choice_ids) selected(id)
  ON CONFLICT (route, watcher_account_id, board_id, choice_id) DO NOTHING
)
SELECT revision FROM changed LIMIT 1;
