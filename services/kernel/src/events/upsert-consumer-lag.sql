-- A lag heartbeat may be retried on the next observation when another writer owns the row.
WITH candidate AS (
  SELECT c.consumer, NULLIF(c.oldest, '')::timestamptz AS oldest_pending_at, statement_timestamp() AS observed_at
  FROM unnest(:consumers::text[], :oldest_pending_ats::text[]) AS c(consumer, oldest)
), due AS MATERIALIZED (
  SELECT candidate.*, existing.consumer IS NOT NULL AS existing
  FROM candidate
  LEFT JOIN core.consumer_lag AS existing USING (consumer)
  WHERE existing.consumer IS NULL
     OR existing.oldest_pending_at IS DISTINCT FROM candidate.oldest_pending_at
     OR existing.observed_at <= candidate.observed_at - interval '60 seconds'
), admitted AS MATERIALIZED (
  SELECT * FROM due
  WHERE pg_try_advisory_xact_lock(hashtextextended('core.consumer_lag/' || consumer, 0))
), locked AS MATERIALIZED (
  SELECT existing.consumer FROM core.consumer_lag AS existing
  JOIN admitted USING (consumer)
  WHERE admitted.existing
  ORDER BY existing.consumer
  FOR NO KEY UPDATE OF existing SKIP LOCKED
)
INSERT INTO core.consumer_lag (consumer, oldest_pending_at, observed_at)
SELECT admitted.consumer, admitted.oldest_pending_at, admitted.observed_at
FROM admitted
LEFT JOIN locked USING (consumer)
WHERE NOT admitted.existing OR locked.consumer IS NOT NULL
ORDER BY admitted.consumer
ON CONFLICT (consumer) DO UPDATE
SET oldest_pending_at = EXCLUDED.oldest_pending_at,
    observed_at = EXCLUDED.observed_at
WHERE core.consumer_lag.observed_at <= EXCLUDED.observed_at;
