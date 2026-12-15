-- unbound: independent consumers on the same native pool can share one
-- immutable suffix. Create a missing zero checkpoint just as the scalar
-- relay does. A concurrent winner, oversized suffix or held row falls back.
WITH request AS MATERIALIZED (
  SELECT * FROM unnest($1::integer[], $2::text[], $3::bigint[])
    AS r(partition_no,consumer,through)
), limits AS (
  SELECT $4::integer AS positions
), enrolled AS (
  INSERT INTO core.consumer_checkpoint(partition_no,consumer)
  SELECT r.partition_no,r.consumer FROM request r JOIN core.partition h USING(partition_no)
  -- SKIP LOCKED below cannot see an uncommitted insert. Bound the unique
  -- index wait inside this autocommit statement, including a late race.
  CROSS JOIN set_config('lock_timeout','1ms',true)
  WHERE $6::boolean AND r.through BETWEEN 1 AND (SELECT positions FROM limits) AND h.position>=r.through
    AND h.write_state='active' AND h.moved_to IS NULL
    AND NOT EXISTS (
      SELECT FROM core.consumer_checkpoint c
      WHERE (c.partition_no,c.consumer)=(r.partition_no,r.consumer)
    )
  ORDER BY r.partition_no,r.consumer
  ON CONFLICT(partition_no,consumer) DO NOTHING
  RETURNING partition_no,consumer,epoch,position
), existing AS MATERIALIZED (
  SELECT c.partition_no, c.consumer, c.epoch, c.position, h.epoch AS head_epoch, h.position AS head_position, r.through
  FROM request r
  JOIN core.consumer_checkpoint c USING (partition_no, consumer)
  JOIN core.partition h USING (partition_no)
  WHERE h.write_state='active' AND h.moved_to IS NULL AND h.position>=r.through
    AND c.position<r.through
    AND (c.epoch IS NULL OR c.epoch=h.epoch)
  ORDER BY c.partition_no,c.consumer
  FOR NO KEY UPDATE OF c SKIP LOCKED
), claimed AS (
  SELECT * FROM existing
  UNION ALL
  -- The statement snapshot cannot see its own inserts through the table.
  SELECT c.partition_no,c.consumer,c.epoch,c.position,h.epoch,h.position,r.through
  FROM enrolled c JOIN request r USING(partition_no,consumer)
  JOIN core.partition h USING(partition_no)
), frames AS (
  SELECT partition_no,head_epoch,head_position,min(position) AS start,max(through) AS through,
         jsonb_agg(jsonb_build_array(consumer,epoch,position::text,through::text)) AS cursors
  FROM claimed GROUP BY partition_no,head_epoch,head_position
  HAVING max(through)-min(position)<=(SELECT positions FROM limits)
)
SELECT f.partition_no,f.head_epoch,f.head_position,
       CASE WHEN e.position=f.start+1 AND e.event_seq=0 THEN f.cursors END AS cursors,
       e.position,e.event_seq,e.event_count,e.epoch,e.id,e.type,e.subject,
       CASE WHEN pg_column_compression(e.data) IS NULL AND pg_column_size(e.data)<=8192 THEN e.data END AS data,
       e.payload_state,to_char(e.recorded_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS time
FROM frames f CROSS JOIN LATERAL (
  SELECT entry.*
  FROM core.outbox entry
  WHERE entry.partition_no=f.partition_no AND entry.position>f.start AND entry.position<=f.through
  ORDER BY entry.position,entry.event_seq LIMIT ($5::integer+1)
) e
ORDER BY f.partition_no,e.position,e.event_seq;
