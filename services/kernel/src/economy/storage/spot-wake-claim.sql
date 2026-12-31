-- Limit candidates before skipping locks. The ordinary ready index covers missed hints.
WITH candidates AS MATERIALIZED (
  SELECT book_id, instrument_id, wake_sequence FROM economy.spot_instrument
  WHERE book_id = :book AND wake_node = :node AND wake_at IS NOT NULL
  ORDER BY wake_at, instrument_id LIMIT 32
), ready AS MATERIALIZED (
  SELECT i.book_id, i.instrument_id, i.wake_sequence FROM candidates c
  JOIN economy.spot_instrument i USING (book_id, instrument_id)
  WHERE i.wake_node = :node AND i.wake_sequence = c.wake_sequence
  FOR UPDATE OF i SKIP LOCKED
), claimed AS (
  UPDATE economy.spot_instrument i SET wake_node = NULL, wake_at = NULL
  FROM ready r WHERE i.book_id = r.book_id AND i.instrument_id = r.instrument_id
    AND i.wake_sequence = r.wake_sequence AND i.wake_node = :node
  RETURNING i.instrument_id, i.revision, i.matching_sequence, i.wake_sequence
)
SELECT instrument_id AS "instrumentId", revision::text AS revision
FROM claimed WHERE matching_sequence = wake_sequence;
