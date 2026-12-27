UPDATE content.publication_watch_notice_work
SET views_done = :done::boolean,
    view_cursor_time = COALESCE(:next_time::nullable(timestamptz), view_cursor_time),
    view_cursor_id = COALESCE(:next_id::nullable(uuid), view_cursor_id)
WHERE route = :route::integer AND post_id = :post_id::uuid AND source_id = :event_id::uuid
  AND view_cursor_time IS NOT DISTINCT FROM :cursor_time::nullable(timestamptz)
  AND view_cursor_id IS NOT DISTINCT FROM :cursor_id::nullable(uuid)
  AND NOT views_done;
