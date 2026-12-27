SELECT board_id, published_at::text AS published_at, view_cursor_time::text AS cursor_time, view_cursor_id
FROM content.publication_watch_notice_work
WHERE route = :route::integer AND post_id = :post_id::uuid AND done AND NOT views_done
  AND source_id = :event_id::uuid AND source_epoch = :epoch::integer AND source_position = :position::bigint
LIMIT 1 FOR UPDATE;
