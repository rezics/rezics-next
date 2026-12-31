INSERT INTO content.publication_frequency_signal
  (route, board_id, signal_id, post_id, thread_id, revision_id, detected_at, expires_at, assessment_due_at)
VALUES (:route::integer, :board_id::uuid, :signal_id::uuid, :post_id::uuid, :thread_id::uuid, :revision_id::uuid,
        :detected_at::text::timestamptz, :expires_at::text::timestamptz,
        CASE WHEN :enabled::boolean AND :detected_at::text::timestamptz > statement_timestamp() - interval '24 hours'
               AND :detected_at::text::timestamptz <= statement_timestamp()
             THEN statement_timestamp() END)
ON CONFLICT DO NOTHING;
