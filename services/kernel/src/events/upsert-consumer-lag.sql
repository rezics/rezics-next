-- Hold the shared reset revision through publication. A busy or superseded sample retries on the next poll.
WITH reset AS MATERIALIZED (
  SELECT revision::text AS revision FROM core.relay_checkpoint_reset
  WHERE singleton FOR SHARE SKIP LOCKED
), candidate AS (
  SELECT c.consumer, NULLIF(c.oldest, '')::timestamptz AS oldest_pending_at,
         c.sampled::timestamptz AS observed_at, NULLIF(c.expected, '')::timestamptz AS expected_at
  FROM unnest(:consumers::text[], :oldest_pending_ats::text[], :observed_ats::text[],
              :expected_ats::text[], :revisions::text[]) AS c(consumer, oldest, sampled, expected, revision)
  JOIN reset USING (revision)
), admitted AS MATERIALIZED (
  SELECT * FROM candidate
  WHERE (expected_at IS NULL OR expected_at < observed_at)
    AND pg_try_advisory_xact_lock(hashtextextended('core.consumer_lag/' || consumer, 0))
), locked AS MATERIALIZED (
  SELECT admitted.*
  FROM admitted
  JOIN core.consumer_lag AS existing USING (consumer)
  WHERE existing.observed_at = admitted.expected_at
    AND (existing.oldest_pending_at IS DISTINCT FROM admitted.oldest_pending_at
         OR existing.observed_at <= admitted.observed_at - interval '60 seconds')
  ORDER BY existing.consumer
  FOR NO KEY UPDATE OF existing SKIP LOCKED
), updated AS (
  UPDATE core.consumer_lag AS lag
  SET oldest_pending_at = locked.oldest_pending_at, observed_at = locked.observed_at
  FROM locked
  WHERE lag.consumer = locked.consumer AND lag.observed_at = locked.expected_at
)
-- A missing row in the scan cannot authorize an update, even if a peer has since committed.
INSERT INTO core.consumer_lag (consumer, oldest_pending_at, observed_at)
SELECT consumer, oldest_pending_at, observed_at FROM admitted
WHERE expected_at IS NULL
ORDER BY consumer
ON CONFLICT (consumer) DO NOTHING;
