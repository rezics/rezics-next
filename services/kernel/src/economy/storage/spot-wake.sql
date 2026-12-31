UPDATE economy.spot_instrument
SET wake_sequence = matching_sequence, wake_node = :node, wake_at = statement_timestamp()
WHERE book_id = :book AND instrument_id = :instrument
  AND matching_sequence = :sequence::text::bigint AND wake_sequence IS DISTINCT FROM matching_sequence;
