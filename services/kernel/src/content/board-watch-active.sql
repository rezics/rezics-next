-- An option re-added after this publication cannot reactivate its previous enrollment.
SELECT w.watch_id
FROM content.publication_watch w
WHERE w.route = :route::integer AND w.watcher_account_id = :owner::uuid
  AND w.board_id = :board_id::uuid AND w.watch_id = :watch_id::uuid AND w.watching
  AND w.created_at < :published_at::timestamptz
  AND CASE WHEN :whole::boolean THEN cardinality(w.choice_ids) = 0 ELSE EXISTS (
    SELECT 1 FROM (
      SELECT watch_id, choice_id, enrolled_at
      FROM content.publication_watch_choice
      WHERE (route, watcher_account_id, board_id) = (w.route, w.watcher_account_id, w.board_id)
      ORDER BY choice_id LIMIT 32
    ) c
    WHERE c.watch_id = w.watch_id AND c.choice_id = ANY(:choices::uuid[])
      AND c.enrolled_at < :published_at::timestamptz
  ) END
LIMIT 1 FOR KEY SHARE OF w;
