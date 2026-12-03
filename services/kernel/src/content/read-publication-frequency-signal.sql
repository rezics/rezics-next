SELECT post_id, thread_id, revision_id
FROM content.publication_frequency_signal
WHERE route = :route::integer AND board_id = :board_id::uuid AND signal_id = :signal_id::uuid
  AND detected_at > transaction_timestamp() - interval '7 days'
  AND expires_at > transaction_timestamp();
