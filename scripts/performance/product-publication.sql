-- Examine only the addressed original Books in their current homes.
WITH target AS (
  SELECT $1::text AS prefix,r.*,$3::text AS subject_index,$4::text AS subject_uuid,
    $5::text AS subject_consumer,$6::bigint AS discovery_generation,
    $7::text AS discovery_uuid,$8::uuid AS allocation,$9::text AS discovery_consumer
    FROM jsonb_to_recordset($2::jsonb) r(home integer,epoch integer,birth bigint,id uuid,route integer,origin uuid,slot integer)
)
SELECT t.id::text AS id,h.position::text AS head,p.lane,p.settled IS TRUE AS settled,
  CASE WHEN p.lane='subject' THEN w.source_position::text END AS "subjectVersion",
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
    AND w.source_position>=t.birth
    AND CASE WHEN w.visible_as_observation THEN
      -- A private cut claims no event at the visible position. Bind the
      -- pending creation to its exact observed slot and current native gate.
      w.visible_position>=w.source_position AND w.writer_position BETWEEN t.birth AND w.source_position
      AND w.writer_transaction_id<>w.visible_transaction_id AND w.reserved_at IS NOT NULL
      AND (w.reservation_origin,w.reservation_position)=(t.origin,t.birth) AND t.slot=0
      AND w.reservation_revision=(SELECT revision FROM core.relay_checkpoint_reset WHERE singleton)
      AND w.catalogue_delete_token IS NULL AND w.repair_locator IS NULL
      AND w.relay_intent IS NULL AND w.relay_receipt IS NULL AND w.relay_rejected_action IS NULL
      AND t.route=(get_byte(uuid_send(t.id),10)*256+get_byte(uuid_send(t.id),11)) AND t.route/16=t.home
      AND (SELECT (b.epoch,b.id)=(t.epoch,t.origin)
           AND b.type='com.rezics.subject.created.v1' AND b.payload_state='present'
           AND b.subject=t.id::text AND b.data=jsonb_build_object('id',b.subject)
        FROM core.outbox b WHERE (b.partition_no,b.position,b.event_seq)=(t.home,t.birth,t.slot))
      AND (SELECT (g.owner_epoch,g.incarnation,g.consumer)=(t.epoch,t.subject_uuid,t.subject_consumer)
           AND g.enrollment_generation>0 AND g.closed_token IS NULL AND g.publication_fence IS NULL
        FROM search.identity_writer_gate g WHERE (g.partition_no,g.physical_target)=(t.home,t.subject_index))
    ELSE w.visible_position>w.source_position END),
  ('discovery',t.discovery_consumer,
    d.settled AND NOT d.deleted AND d.position BETWEEN t.birth AND h.position
    AND (d.book_write_index_uuid IS NULL OR
      (d.book_write_index_uuid,d.book_write_allocation)=(t.discovery_uuid,t.allocation)))
) p(lane,consumer,settled)
LEFT JOIN core.consumer_checkpoint c ON (c.partition_no,c.consumer)=(t.home,p.consumer)
LEFT JOIN core.outbox o ON (o.partition_no,o.position,o.event_seq,o.epoch)=(t.home,c.position+1,0,t.epoch)
  AND (c.epoch=t.epoch OR c.position=0) AND c.position<h.position;
