-- unbound: inspect the bounded tail of the current owner's ordered outbox.
-- An oversized event cannot certify an inline read. A projector reading one exact
-- envelope may load the full retained payload. Keep every position for validation.
WITH input AS (
  SELECT * FROM unnest($1::integer[], $2::integer[], $3::bigint[], $4::bigint[])
    i(home,epoch,checkpoint,through)
), bounds AS (SELECT $5::integer AS cap), bounded AS (
  SELECT i.home AS partition_no,p.epoch AS head_epoch,e.position,e.event_seq,e.event_count,e.epoch,e.id,
         CASE WHEN e.payload_state='present' THEN e.type END AS type,
         e.subject,CASE WHEN $6::boolean OR (pg_column_compression(e.data) IS NULL AND pg_column_size(e.data)<=8192)
                        THEN e.data END AS data,e.payload_state,
         to_char(e.recorded_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS time
  FROM input i
  CROSS JOIN LATERAL (
    SELECT epoch FROM core.partition
    WHERE partition_no=i.home AND epoch=i.epoch AND position>=i.through
      AND write_state='active' AND moved_to IS NULL
    LIMIT 1
  ) p
  CROSS JOIN LATERAL (
    SELECT * FROM core.outbox
    WHERE partition_no=i.home AND position>i.checkpoint AND position<=i.through
    ORDER BY position,event_seq LIMIT (SELECT cap FROM bounds)
  ) e
  LIMIT (SELECT cap FROM bounds)
)
SELECT * FROM bounded ORDER BY partition_no,position,event_seq;
