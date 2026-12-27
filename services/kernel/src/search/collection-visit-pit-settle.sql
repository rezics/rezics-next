-- The sole opener can prove non-dispatch or deletion before attachment.
-- Once attached, only the exact worker ticket and locator can settle.
WITH released AS (
  DELETE FROM search.collection_visit_pit
  WHERE partition_no=0 AND episode=:episode::uuid
    AND ((ticket=:ticket::uuid AND locator=:locator::nullable(text))
      OR (opener=:ticket AND ticket IS NULL AND locator IS NULL AND :locator::nullable(text) IS NULL))
  RETURNING episode,shards
), scrubbed AS (
  -- The expired header can still be waiting behind a large result drain.
  UPDATE search.collection_visit h SET reader=NULL
  FROM released r WHERE h.partition_no=0 AND h.episode=r.episode
    AND h.reader IS NOT NULL AND h.expires_at<=clock_timestamp()
)
UPDATE search.collection_visit_pit_budget b SET used=b.used-r.shards
FROM released r WHERE b.partition_no=0;
