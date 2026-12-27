-- Only a cursorless request may resume a build. Pin the observed version even
-- when a competing commit changes the target row while this UPDATE waits.
WITH observed AS MATERIALIZED (
  SELECT episode, version, complete, checkpoint, reader, watermark,
         result_count AS count, charged_bytes AS bytes,
         expires_at <= clock_timestamp() AS expired
  FROM search.collection_visit
  WHERE partition_no=0 AND binding=:binding::bytea AND NOT retired
  LIMIT 1
), acquired AS (
  UPDATE search.collection_visit h
  SET lease=:lease::uuid, lease_until=:until::timestamptz
  FROM observed o
  WHERE h.partition_no=0 AND h.binding=:binding AND h.episode=o.episode AND h.version=o.version
    AND NOT o.expired AND NOT o.complete AND NOT h.retired AND NOT h.complete
    AND (h.lease_until IS NULL OR h.lease_until <= clock_timestamp())
    AND h.expires_at > clock_timestamp() AND :until > clock_timestamp()
  RETURNING h.lease
)
SELECT o.episode, o.version::text AS version, o.complete, o.checkpoint, o.reader, o.watermark,
       o.count, o.bytes, o.expired, (SELECT lease FROM acquired) AS acquired,
       CASE WHEN o.reader IS NOT NULL THEN (
         SELECT p.cluster_id FROM search.collection_visit_pit p
         WHERE p.partition_no=0 AND p.episode=o.episode AND p.ticket IS NULL AND p.due>clock_timestamp()
       ) END AS cluster
FROM observed o;
