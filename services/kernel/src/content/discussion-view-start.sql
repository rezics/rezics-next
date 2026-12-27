-- A later event can be refused before its first page. Never reopen it or another worker's cursor.
WITH recorded AS (
  INSERT INTO content.publication_watch_notice_work AS work
    (route, post_id, board_id, thread_id, source_epoch, source_position, source_id, published_at, done, views_done)
  VALUES
    (:route::integer, :post_id::uuid, :board_id::uuid, :thread_id::uuid, :epoch::integer,
     :position::bigint, :event_id::uuid, :published_at::timestamptz, true, :refused::boolean)
  ON CONFLICT (route, source_id) DO UPDATE SET views_done = true
  WHERE EXCLUDED.views_done AND NOT work.views_done
    AND (work.post_id, work.board_id, work.thread_id, work.source_epoch, work.source_position, work.published_at)
      = (EXCLUDED.post_id, EXCLUDED.board_id, EXCLUDED.thread_id,
         EXCLUDED.source_epoch, EXCLUDED.source_position, EXCLUDED.published_at)
  RETURNING source_id
)
SELECT source_id FROM recorded LIMIT 1;
