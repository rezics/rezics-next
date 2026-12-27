-- Preserve the oldest due key across slices so a full store releases a slot
-- before paying every other visit's drain. Skip concurrent head holders.
WITH due AS MATERIALIZED (
  SELECT partition_no, episode FROM search.collection_visit
  WHERE partition_no=0 AND expires_at<=statement_timestamp()
  ORDER BY expires_at,episode LIMIT 1 FOR UPDATE SKIP LOCKED
), victims AS MATERIALIZED (
  SELECT d.partition_no,d.episode,v.terminal
  FROM due d CROSS JOIN LATERAL (
    SELECT r.terminal FROM search.collection_visit_result r
    WHERE r.partition_no=d.partition_no AND r.episode=d.episode
    ORDER BY r.terminal LIMIT 100
  ) v
), drained AS (
  DELETE FROM search.collection_visit_result r USING victims v
  WHERE r.partition_no=0 AND r.episode=v.episode AND r.terminal=v.terminal
  RETURNING r.terminal
), retired AS (
  UPDATE search.collection_visit h
  SET retired=true, checkpoint=NULL, reader=NULL, watermark=NULL, lease=NULL, lease_until=NULL
  FROM due d WHERE h.partition_no=0 AND h.episode=d.episode AND NOT h.retired AND EXISTS (SELECT FROM drained)
), released AS (
  DELETE FROM search.collection_visit h USING due d
  WHERE h.partition_no=0 AND h.episode=d.episode AND NOT EXISTS (SELECT FROM victims)
)
SELECT episode FROM due;
