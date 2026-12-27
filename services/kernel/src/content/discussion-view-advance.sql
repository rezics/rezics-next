-- A partial reply window can advance without finishing a single enrollment.
WITH advanced AS (
  UPDATE content.publication_watch_notice_work
  SET views_done = :done::boolean, view_step = view_step + 1,
      view_cursor_time = COALESCE(:next_time::nullable(timestamptz), view_cursor_time),
      view_cursor_id = COALESCE(:next_id::nullable(uuid), view_cursor_id),
      view_resume_id = :resume_id::nullable(uuid),
      reply_before_at = :before_at::nullable(timestamptz),
      reply_before_id = :before_id::nullable(uuid),
      reply_source = :source::nullable(text)
  WHERE route = :route::integer AND post_id = :post_id::uuid AND source_id = :event_id::uuid
    AND view_step = :step::bigint AND done AND NOT views_done
  RETURNING source_id
)
SELECT source_id FROM advanced LIMIT 1;
