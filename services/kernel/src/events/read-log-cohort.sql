-- unbound: read the existing checkpoints of independently admitted ready homes.
WITH homes AS (
  SELECT home
  FROM unnest($1::integer[]) AS selected(home)
), bounds AS (
  SELECT $4::integer+1 AS rows_per_home
), claimed AS MATERIALIZED (
  SELECT c.partition_no, c.epoch AS checkpoint_epoch, c.position AS checkpoint_position,
         h.epoch AS head_epoch, h.position AS through,
         CASE WHEN $5::boolean THEN set_config('synchronous_commit','off',true) END AS lock_only
  FROM homes
  JOIN core.consumer_checkpoint c ON (c.partition_no,c.consumer)=(homes.home,$2::text)
  JOIN core.partition h ON h.partition_no=c.partition_no
  WHERE h.write_state='active' AND h.moved_to IS NULL
    AND h.position - c.position <= $3::integer
  ORDER BY c.partition_no
  FOR UPDATE OF c SKIP LOCKED
)
SELECT c.partition_no,c.checkpoint_epoch,c.checkpoint_position,c.head_epoch,
       next.position,next.event_seq,next.event_count,next.epoch,next.id,next.type,next.subject,
       CASE WHEN pg_column_compression(next.data) IS NULL AND pg_column_size(next.data)<=8192
            THEN next.data END AS data,
       next.payload_state,
       to_char(next.recorded_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS time
FROM claimed c
LEFT JOIN LATERAL (
  SELECT positions.position, outbox.event_seq,outbox.event_count,outbox.epoch,outbox.id,
         outbox.type,outbox.subject,outbox.data,outbox.payload_state,outbox.recorded_at
  FROM generate_series(c.checkpoint_position+1,c.through) positions(position)
  LEFT JOIN LATERAL (
    SELECT *
    FROM core.outbox e
    WHERE (e.partition_no,e.position)=(c.partition_no,positions.position)
    ORDER BY e.event_seq
    LIMIT (SELECT rows_per_home FROM bounds)
  ) outbox ON true
  ORDER BY positions.position,outbox.event_seq
  LIMIT (SELECT rows_per_home FROM bounds)
) next ON true
ORDER BY c.partition_no,next.position,next.event_seq;
