SELECT signal_id
FROM content.publication_frequency_signal
WHERE route = :route::integer AND board_id = :board_id::uuid AND signal_id = :signal_id::uuid
  AND post_id = :post_id::uuid AND thread_id = :thread_id::uuid AND revision_id = :revision_id::uuid
  AND assessment IS NULL AND assessment_attempt = :assessment_attempt::smallint
  AND assessment_due_at = :lease::text::timestamptz AND assessment_due_at > clock_timestamp()
  AND detected_at > GREATEST(clock_timestamp(), :as_of::text::timestamptz) - interval '24 hours'
  AND expires_at > clock_timestamp()
LIMIT 1;
