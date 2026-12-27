-- Keyset over raw view enrollments, with a finite prefix per necessary original.
-- Several matching alternatives of the same view share an identical continuation key.
WITH candidates AS MATERIALIZED (
  SELECT next.*
  FROM unnest(:anchors::uuid[]) AS selected(id)
  CROSS JOIN LATERAL (
    SELECT route, account_id, view_id, enrolled_at
    FROM content.discussion_view_alert
    WHERE board_id = :board_id::uuid AND signal = :signal::text AND anchor_id = selected.id
      AND enrolled_at < :published_at::timestamptz
      AND (enrolled_at, view_id) > (COALESCE(:cursor_time::nullable(timestamptz), '-infinity'::timestamptz),
                                    COALESCE(:cursor_id::nullable(uuid), '00000000-0000-0000-0000-000000000000'::uuid))
    ORDER BY enrolled_at, view_id
    LIMIT :limit::integer
  ) AS next
)
SELECT route, account_id, view_id, enrolled_at::text AS cursor_time
FROM candidates
GROUP BY route, account_id, view_id, enrolled_at
ORDER BY enrolled_at, view_id LIMIT :limit::integer;
