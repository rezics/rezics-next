-- unbound: at most 32 exact source-home addresses. A running ordered
-- grant presents the holder commit itself. Recovery uses its durable page.
-- The independent Page consumer must be immediately before this birth.
WITH requested AS (
  SELECT * FROM unnest($1::integer[], $2::integer[], $3::bigint[], $4::bigint[], $5::uuid[], $6::text[],
                       $7::integer[], $8::uuid[], $9::text[], $10::uuid[], $11::uuid[], $12::uuid[],
                       $13::uuid[], $14::uuid[], $15::bigint[])
    AS i(partition_no, epoch, after_position, origin_position, envelope_id, outbound,
         route, holder, property, statement_id, target, slot_id, live_transaction, dependency_event, live_position)
)
SELECT i.partition_no, link.order_key IS NOT NULL AS prepared, link.order_key, link.target_type,
  coalesce(dependency.ready,false) AS dependency_ready
FROM requested i
CROSS JOIN LATERAL (
  SELECT h.position FROM core.consumer_checkpoint c
  JOIN core.partition h USING(partition_no)
  WHERE (c.partition_no,h.epoch,c.position,c.consumer)=(i.partition_no,i.epoch,i.after_position,'semantic_links')
    AND (c.epoch=i.epoch OR (c.epoch IS NULL AND c.position=0 AND i.epoch=1))
    AND h.write_state='active' AND h.moved_to IS NULL AND h.position>=i.origin_position
  LIMIT 1
) current_cut
CROSS JOIN LATERAL (
  SELECT 1 FROM core.outbox e
  WHERE e.partition_no=i.partition_no AND e.epoch=i.epoch AND e.position=i.origin_position
    AND e.event_count=3 AND e.payload_state='present' AND
      ((e.event_seq=0 AND e.id=i.envelope_id) OR
       (e.event_seq=1 AND e.type='com.rezics.semantic.links.changed.v1') OR
       (e.event_seq=2 AND e.id=i.dependency_event))
  HAVING count(*)=3
) original
LEFT JOIN LATERAL (
  SELECT true AS ready FROM core.consumer_checkpoint p
  WHERE (p.partition_no,p.consumer)=(i.partition_no,'semantic_subject_page_publication')
    AND (p.epoch=i.epoch OR (p.epoch IS NULL AND p.position=0 AND i.epoch=1))
    AND p.position=i.origin_position-1
  LIMIT 1
) dependency ON true
LEFT JOIN LATERAL (
  -- A private transaction proves only this copy at its observed cut.
  -- Its original owns the native position, never the private receiver.
  SELECT d.page_key, d.envelope_id, d.holder_key,
    CASE WHEN proof.transaction_id IS NOT NULL THEN d.receiver_transaction_id END AS transaction_id
  FROM semantic.ordinary_link_delivery d
  LEFT JOIN semantic.erasure_source_commit proof
    ON (proof.partition_no,proof.epoch,proof.position,proof.transaction_id)
     = (i.partition_no,d.receiver_epoch,coalesce(d.receiver_position,d.origin_position),
        coalesce(d.holder_original_v1,d.receiver_transaction_id))
    AND (d.holder_through IS NULL OR d.holder_through<=current_cut.position)
    AND d.receiver_partition=i.partition_no AND d.receiver_epoch=i.epoch
  WHERE (d.partition_no,d.origin_epoch,d.origin_position)=(i.partition_no,i.epoch,i.origin_position)
    AND d.page_key=i.outbound
  LIMIT 1
) page ON true
LEFT JOIN LATERAL (
  SELECT c.transaction_id FROM semantic.erasure_source_commit c
  -- Both the native position and the transaction index have exact keys.
  WHERE (c.partition_no,c.epoch,c.position,c.transaction_id)
      = (i.partition_no,i.epoch,i.live_position,i.live_transaction)
    AND i.live_position>i.origin_position
  LIMIT 1
) live ON true
LEFT JOIN LATERAL (
  SELECT l.order_key, l.target_type FROM semantic.outbound_link l
  WHERE (l.route,l.subject_id,l.property,l.statement_id,l.target_subject_id,l.slot_id)
      = (i.route,i.holder,i.property,i.statement_id,i.target,i.slot_id)
    AND l.context_id='00000000-0000-8000-8000-000000000000' AND l.filter_value='00000000-0000-0000-0000-000000000000'
    AND l.relation AND l.present AND NOT l.suppressed AND l.outbound_order='name'
    AND (page.holder_key IS NULL OR l.erasure_key=page.holder_key)
    AND (l.source_revision,l.source_security_revision)=(1,0) AND l.recorded_transaction_id=coalesce(page.transaction_id,live.transaction_id)
  LIMIT 1
) link ON true
WHERE (page.page_key IS NULL OR (page.envelope_id=i.envelope_id AND page.transaction_id IS NOT NULL AND link.order_key IS NOT NULL))
  AND (i.live_transaction IS NULL OR
    (i.live_position IS NULL AND page.holder_key IS NOT NULL AND page.transaction_id=i.live_transaction) OR
    (live.transaction_id IS NOT NULL AND link.order_key IS NOT NULL
    AND (page.page_key IS NULL OR page.transaction_id=live.transaction_id)))
  AND NOT EXISTS (
    SELECT FROM semantic.ordinary_link_delivery d
    WHERE (d.partition_no,d.origin_epoch,d.origin_position)=(i.partition_no,i.epoch,i.origin_position)
      AND d.page_key<>i.outbound
  );
