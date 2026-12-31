-- The lane index bounds the head check even when other consumers are behind.
SELECT 1 AS admitted
FROM rating.delivery_lane l
JOIN rating.delivery d USING (partition_no, consumer)
JOIN core.history_event_consumer h USING (partition_no, consumer, position, event_seq)
JOIN core.outbox o USING (partition_no, position, event_seq)
JOIN core.partition p USING (partition_no)
WHERE l.partition_no = :partition_no::integer AND l.consumer = 'rating_subject_merge_job'
  AND l.lease = :lease::uuid
  AND d.position = :position::bigint AND d.event_seq = :event_seq::integer
  AND (d.position, d.event_seq) = (
    SELECT head.position, head.event_seq FROM rating.delivery head
    WHERE head.partition_no = l.partition_no AND head.consumer = l.consumer
    ORDER BY head.position, head.event_seq LIMIT 1
  )
  AND d.epoch = :epoch::integer AND d.event_id = :event_id::uuid
  AND d.progress IS NOT DISTINCT FROM CASE WHEN :token::nullable(uuid) IS NULL THEN NULL
    ELSE jsonb_build_object('token', :token::nullable(uuid)) END
  AND h.state = 'open' AND NOT h.coordinate_only AND h.workflow_id = :workflow_id::text
  AND p.write_state = 'active' AND p.moved_to IS NULL AND p.epoch = d.epoch AND p.position >= d.position
  AND o.payload_state = 'present' AND o.epoch = d.epoch AND o.id = d.event_id
  AND to_char(o.recorded_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') = :event_time::text
  AND o.type = 'com.rezics.subject.merged.v1' AND o.subject = :target_id::uuid::text
  AND o.data = jsonb_build_object('id', :target_id::uuid, 'survivor', :survivor_id::uuid)
LIMIT 1 FOR SHARE OF l, d, h, o, p;
