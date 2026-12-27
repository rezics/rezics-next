-- Later signals have no board pass. Only open work when a bounded seek has found an enrollment.
INSERT INTO content.publication_watch_notice_work
  (route, post_id, board_id, thread_id, source_epoch, source_position, source_id, published_at, done)
VALUES
  (:route::integer, :post_id::uuid, :board_id::uuid, :thread_id::uuid, :epoch::integer,
   :position::bigint, :event_id::uuid, :published_at::timestamptz, true)
ON CONFLICT (route, source_id) DO NOTHING;
