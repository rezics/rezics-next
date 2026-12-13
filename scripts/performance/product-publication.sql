-- Examine only the original Book in its current home. No all-catalogue backlog estimate.
WITH target AS (
  SELECT $1::text AS prefix,$2::integer AS home,$3::integer AS epoch,$4::bigint AS birth,
    $5::uuid AS id,$6::integer AS route,$7::text AS subject_index,$8::text AS subject_uuid,
    $9::text AS subject_consumer,$10::bigint AS discovery_generation,
    $11::text AS discovery_uuid,$12::uuid AS allocation,$13::text AS discovery_consumer
)
SELECT p.lane,p.settled IS TRUE AS settled,
  (c.epoch=t.epoch AND c.position BETWEEN t.birth AND h.position) IS TRUE AS covered,
  floor(extract(epoch FROM (statement_timestamp()-o.recorded_at))*1000)::float8 AS "oldestPendingMs"
FROM target t
JOIN core.partition h ON (h.partition_no,h.epoch)=(t.home,t.epoch) AND h.position>=t.birth
  AND h.write_state='active' AND h.moved_to IS NULL
LEFT JOIN search.identity_writer w ON (w.partition_no,w.physical_target,w.original_id)=(t.home,t.subject_index,t.id)
LEFT JOIN search.discovery_copy d ON (d.route,d.source_id,d.prefix,d.generation,d.kind)=
  (t.route,t.id,t.prefix,t.discovery_generation,'schema:Book')
CROSS JOIN LATERAL (VALUES
  ('subject',t.subject_consumer,
    w.owner_epoch=t.epoch AND w.incarnation=t.subject_uuid AND w.writer_token IS NULL AND w.closed_job IS NULL
    AND w.dispatch_state='settled' AND w.visible_transaction_id=w.settled_transaction_id
    AND w.visible_position=w.settled_position AND w.visible_position<=h.position
    AND w.visible_position>w.source_position AND w.source_position>=t.birth),
  ('discovery',t.discovery_consumer,
    d.settled AND NOT d.deleted AND d.position BETWEEN t.birth AND h.position
    AND (d.book_write_index_uuid IS NULL OR
      (d.book_write_index_uuid,d.book_write_allocation)=(t.discovery_uuid,t.allocation)))
) p(lane,consumer,settled)
LEFT JOIN core.consumer_checkpoint c ON (c.partition_no,c.consumer)=(t.home,p.consumer)
LEFT JOIN core.outbox o ON (o.partition_no,o.position,o.event_seq,o.epoch)=(t.home,c.position+1,0,t.epoch)
  AND (c.epoch=t.epoch OR c.position=0) AND c.position<h.position;
