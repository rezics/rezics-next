WITH head AS MATERIALIZED (
  SELECT * FROM rating.delivery
  WHERE partition_no=:partition_no::integer AND consumer=:consumer::text
  ORDER BY position,event_seq LIMIT 1 FOR UPDATE
), original AS MATERIALIZED (
  SELECT d.partition_no,d.position,d.event_seq,d.consumer FROM head d
  JOIN core.history_event_consumer h USING(partition_no,position,event_seq,consumer)
  JOIN core.outbox o USING(partition_no,position,event_seq)
  JOIN core.partition p USING(partition_no)
  WHERE d.position=:source_position::text::bigint AND d.event_seq=:event_seq::integer
    AND d.epoch=:epoch::integer AND d.event_id=:event_id::uuid
    AND h.workflow_id=:workflow_id::text AND h.state='open' AND NOT h.coordinate_only
    AND o.epoch=d.epoch AND o.id=d.event_id AND o.payload_state='present'
    AND p.write_state='active' AND p.moved_to IS NULL AND p.epoch=d.epoch AND p.position>=d.position
  FOR UPDATE OF h FOR SHARE OF o,p
), checkpoint AS (
  UPDATE rating.delivery d SET progress=:progress::jsonb FROM original r
  WHERE NOT :done::boolean
    AND (d.partition_no,d.position,d.event_seq,d.consumer)=(r.partition_no,r.position,r.event_seq,r.consumer)
  RETURNING d.partition_no,d.position,d.event_seq,d.consumer
), completed AS (
  UPDATE core.history_event_consumer h SET state='completed',coordinate_only=true FROM original r
  WHERE :done::boolean
    AND (h.partition_no,h.position,h.event_seq,h.consumer)=(r.partition_no,r.position,r.event_seq,r.consumer)
  RETURNING h.partition_no,h.position,h.event_seq,h.consumer
), retired AS (
  DELETE FROM rating.delivery d USING completed r
  WHERE (d.partition_no,d.position,d.event_seq,d.consumer)=(r.partition_no,r.position,r.event_seq,r.consumer)
  RETURNING d.partition_no,d.position,d.event_seq,d.consumer
), schedule AS (
  UPDATE rating.delivery_lane l
  SET lease=NULL,next_run=CASE WHEN NOT :done::boolean OR EXISTS(
    SELECT FROM rating.delivery d WHERE d.partition_no=r.partition_no AND d.consumer=r.consumer
      AND (d.position,d.event_seq)>(r.position,r.event_seq)
  ) THEN clock_timestamp() END
  FROM (SELECT * FROM checkpoint UNION ALL SELECT * FROM retired) r
  WHERE (l.partition_no,l.consumer)=(r.partition_no,r.consumer) AND l.lease=:lease::uuid
  RETURNING l.partition_no
)
SELECT EXISTS(SELECT FROM schedule) AS saved LIMIT 1;
