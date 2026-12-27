WITH page AS MATERIALIZED (
  SELECT route, source_id
  FROM content.thread_watch_notice_work
  WHERE route = :route::integer AND published_at < :cutoff::timestamptz
  ORDER BY published_at, source_id
  LIMIT :limit::integer
  FOR UPDATE
)
DELETE FROM content.thread_watch_notice_work AS work
USING page
WHERE (work.route, work.source_id) = (page.route, page.source_id)
RETURNING work.source_id;
