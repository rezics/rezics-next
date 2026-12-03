UPDATE content.publication_frequency_signal
SET reviewed_at = :reviewed_at::timestamptz
WHERE route = :route::integer AND board_id = :board_id::uuid AND signal_id = :signal_id::uuid
  AND reviewed_at IS NULL AND expires_at > transaction_timestamp()
RETURNING to_char(reviewed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS reviewed_at;
