-- Read at most one page per surviving option and a whole-place page. A watch can
-- match several ranges at different enrollment times. Page by its earliest raw key.
WITH candidates AS MATERIALIZED (
  (
    SELECT route, watch_id, watcher_account_id, created_at, false AS scoped
    FROM content.publication_watch
    WHERE board_id = :board_id::uuid AND watching AND cardinality(choice_ids) = 0
      AND created_at < :published_at::timestamptz
      AND (created_at, watch_id) > (COALESCE(:cursor_time::nullable(timestamptz), '-infinity'::timestamptz),
                                    COALESCE(:cursor_id::nullable(uuid), '00000000-0000-0000-0000-000000000000'::uuid))
    ORDER BY created_at, watch_id
    LIMIT :limit::integer
  )
  UNION ALL
  SELECT entry.route, entry.watch_id, entry.watcher_account_id, entry.enrolled_at, true
  FROM unnest(:choices::uuid[]) AS selected(id)
  CROSS JOIN LATERAL (
    SELECT route, watch_id, watcher_account_id, enrolled_at
    FROM content.publication_watch_choice
    WHERE board_id = :board_id::uuid AND choice_id = selected.id
      AND enrolled_at < :published_at::timestamptz
      AND (enrolled_at, watch_id) > (COALESCE(:cursor_time::nullable(timestamptz), '-infinity'::timestamptz),
                                     COALESCE(:cursor_id::nullable(uuid), '00000000-0000-0000-0000-000000000000'::uuid))
    ORDER BY enrolled_at, watch_id
    LIMIT :limit::integer
  ) entry
), page AS MATERIALIZED (
  SELECT route, watch_id, watcher_account_id, min(created_at) AS created_at, scoped
  FROM candidates
  GROUP BY route, watch_id, watcher_account_id, scoped
  ORDER BY min(created_at), watch_id
  LIMIT :limit::integer
)
-- Read all of this recipient's intersections, even beyond the range prefixes.
-- Later duplicate keys advance the durable cursor without a second recipient decision.
SELECT p.route, p.watch_id, p.watcher_account_id, p.created_at::text AS created_at,
       p.scoped, matches.choice_ids, p.created_at > matches.first_at AS duplicate
FROM page p
LEFT JOIN LATERAL (
  SELECT min(c.enrolled_at) AS first_at, array_agg(c.choice_id ORDER BY c.choice_id) AS choice_ids
  FROM (
    SELECT watch_id, choice_id, enrolled_at
    FROM content.publication_watch_choice
    WHERE p.scoped AND (route, watcher_account_id, board_id) = (p.route, p.watcher_account_id, :board_id::uuid)
    ORDER BY choice_id LIMIT 32
  ) c
  WHERE c.watch_id = p.watch_id AND c.enrolled_at < :published_at::timestamptz
    AND c.choice_id = ANY(:choices::uuid[])
) matches ON true
ORDER BY p.created_at, p.watch_id;
