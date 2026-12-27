-- Seek each matching scope separately before merging. The watch key admits at most one scope per reader.
WITH candidates AS MATERIALIZED (
  (
    SELECT route, watch_id, watcher_account_id, created_at, choice_id
    FROM content.publication_watch
    WHERE board_id = :board_id::uuid AND watching AND choice_id IS NULL
      AND created_at < :published_at::timestamptz
      AND (created_at, watch_id) > (COALESCE(:cursor_time::nullable(timestamptz), '-infinity'::timestamptz),
                                    COALESCE(:cursor_id::nullable(uuid), '00000000-0000-0000-0000-000000000000'::uuid))
    ORDER BY created_at, watch_id
    LIMIT :limit::integer
  )
  UNION ALL
  SELECT entry.route, entry.watch_id, entry.watcher_account_id, entry.created_at, entry.choice_id
  FROM unnest(:choices::uuid[]) AS selected(id)
  CROSS JOIN LATERAL (
    SELECT route, watch_id, watcher_account_id, created_at, choice_id
    FROM content.publication_watch
    WHERE board_id = :board_id::uuid AND watching AND choice_id = selected.id
      AND created_at < :published_at::timestamptz
      AND (created_at, watch_id) > (COALESCE(:cursor_time::nullable(timestamptz), '-infinity'::timestamptz),
                                    COALESCE(:cursor_id::nullable(uuid), '00000000-0000-0000-0000-000000000000'::uuid))
    ORDER BY created_at, watch_id
    LIMIT :limit::integer
  ) entry
)
SELECT route, watch_id, watcher_account_id, created_at::text AS created_at, choice_id
FROM candidates
ORDER BY candidates.created_at, candidates.watch_id
LIMIT :limit::integer;
