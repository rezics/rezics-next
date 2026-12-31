UPDATE content.publication_frequency_signal
SET assessment = CASE WHEN detected_at > GREATEST(clock_timestamp(), :as_of::text::timestamptz) - interval '24 hours'
                       AND expires_at > clock_timestamp() THEN :assessment::nullable(jsonb) END,
    assessment_due_at = CASE WHEN :retry::boolean AND assessment_attempt < 3
                              AND detected_at + interval '24 hours' >
                                  GREATEST(clock_timestamp(), :as_of::text::timestamptz)
                                  + assessment_attempt * interval '5 seconds'
                              AND expires_at > clock_timestamp() + assessment_attempt * interval '5 seconds'
                             THEN clock_timestamp() + assessment_attempt * interval '5 seconds' END
WHERE route = :route::integer AND board_id = :board_id::uuid AND signal_id = :signal_id::uuid
  AND post_id = :post_id::uuid AND thread_id = :thread_id::uuid AND revision_id = :revision_id::uuid
  AND assessment IS NULL AND assessment_attempt = :assessment_attempt::smallint
  AND assessment_due_at = :lease::text::timestamptz AND assessment_due_at > clock_timestamp();
