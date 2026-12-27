SELECT board_id, published_at::text AS published_at, view_cursor_time::text AS cursor_time, view_cursor_id,
       done, views_done, view_step, view_resume_id, reply_source, reply_before_id,
       to_char(reply_before_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS reply_before_at
FROM content.publication_watch_notice_work
WHERE route = :route::integer AND post_id = :post_id::uuid
  AND source_id = :event_id::uuid AND source_epoch = :epoch::integer AND source_position = :position::bigint
LIMIT 1 FOR UPDATE;
