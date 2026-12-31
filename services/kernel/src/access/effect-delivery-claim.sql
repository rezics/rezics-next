-- unbound: one indexed due home then one indexed native slot.
WITH due AS MATERIALIZED (
    SELECT consumer,partition_no
    FROM access.effect_delivery_home
    WHERE consumer=:consumer::text AND next_attempt<=statement_timestamp()
    ORDER BY next_attempt,partition_no
    LIMIT 1 FOR UPDATE SKIP LOCKED
), held AS (
    UPDATE access.effect_delivery_home h
    SET lease=gen_random_uuid(),next_attempt=clock_timestamp()+interval '90 seconds'
    FROM due WHERE (h.consumer,h.partition_no)=(due.consumer,due.partition_no)
    RETURNING h.consumer,h.partition_no,h.lease
)
SELECT h.partition_no AS "partition",h.lease,d.position,d.event_seq AS "eventSeq",
       c.workflow_id AS "workflowId",o.epoch,o.type,o.id,o.subject,o.data,
       to_char(o.recorded_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS time
FROM held h
CROSS JOIN LATERAL (
    SELECT position,event_seq FROM access.effect_delivery
    WHERE consumer=h.consumer AND partition_no=h.partition_no AND ready_at<=statement_timestamp()
    ORDER BY ready_at,position,event_seq
    LIMIT 1
) d
LEFT JOIN core.history_event_consumer c
  ON (c.partition_no,c.position,c.event_seq,c.consumer)=(h.partition_no,d.position,d.event_seq,h.consumer)
 AND c.state='open'
LEFT JOIN core.outbox o
  ON (o.partition_no,o.position,o.event_seq)=(h.partition_no,d.position,d.event_seq)
 AND o.payload_state='present'
LIMIT 1;
