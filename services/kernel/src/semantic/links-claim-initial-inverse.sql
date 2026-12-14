-- unbound: 2–32 distinct, immediately next originals and one native target.
-- Run after the upsert. A stale source or an omitted, newer or withdrawn
-- copy must make the caller roll back the whole receiving command.
WITH requested AS MATERIALIZED (
  SELECT * FROM jsonb_to_recordset($1::jsonb) AS r(
    home integer, epoch integer, pos bigint, events jsonb, route integer, holder uuid,
    property text, statement uuid, slot uuid
  )
), destination AS (
  SELECT $2::integer AS route, $3::uuid AS id, $4::uuid AS tx
), received AS (
  INSERT INTO semantic.ordinary_link_delivery (
    partition_no, origin_epoch, origin_position, envelope_id, page_key,
    receiver_partition, receiver_epoch, receiver_position, receiver_transaction_id
  )
  SELECT i.home,i.epoch,i.pos,(i.events->0->>'id')::uuid,'in:'||native.partition_no||':0',
         native.partition_no,native.epoch,native.position,native.transaction_id
  FROM requested i
  CROSS JOIN destination target
  CROSS JOIN semantic.erasure_source_commit native
  CROSS JOIN LATERAL (
    SELECT 1 FROM core.consumer_checkpoint c
    JOIN core.partition h USING(partition_no)
    WHERE (c.partition_no,c.consumer,c.position,h.epoch)=(i.home,'semantic_links',i.pos-1,i.epoch)
      AND (c.epoch=i.epoch OR (c.epoch IS NULL AND i.pos=1 AND i.epoch=1))
      AND h.write_state='active' AND h.moved_to IS NULL AND h.position>=i.pos
    LIMIT 1 FOR SHARE OF c NOWAIT
  ) ordered
  CROSS JOIN LATERAL (
    SELECT 1 FROM (
      SELECT 1 FROM core.outbox e
      WHERE (e.partition_no,e.epoch,e.position)=(i.home,i.epoch,i.pos)
        AND e.event_count=3 AND e.payload_state='present' AND e.subject=i.holder::text
        AND e.id=(i.events->e.event_seq->>'id')::uuid AND e.type=i.events->e.event_seq->>'type'
        AND e.data=i.events->e.event_seq->'data'
      FOR SHARE OF e NOWAIT
    ) original HAVING count(*)=3
  ) live
  CROSS JOIN LATERAL (
    SELECT s.recorded_transaction_id FROM semantic.subject s
    WHERE (s.route,s.subject_id)=(i.route,i.holder) AND s.visibility='visible'
      AND s.security_revision=0 AND NOT s.projection_pending
    LIMIT 1
  ) holder
  CROSS JOIN LATERAL (
    SELECT f.operation,f.statement_id,f.property,f.relation,f.recorded_transaction_id
    FROM semantic.fact f WHERE (f.route,f.subject_id,f.slot_id)=(i.route,i.holder,i.slot)
    ORDER BY f.log_seq DESC LIMIT 1
  ) head
  CROSS JOIN LATERAL (
    SELECT 1 FROM semantic.inbound_link l
    WHERE (l.route,l.subject_id,l.property,l.source_subject_id,l.statement_id)
      = (target.route,target.id,i.property,i.holder,i.statement)
      AND l.context_id='00000000-0000-8000-8000-000000000000' AND l.filter_value='00000000-0000-0000-0000-000000000000'
      AND l.recorded_transaction_id=target.tx AND (l.source_revision,l.source_security_revision)=(1,0)
      AND l.present AND NOT l.suppressed
    LIMIT 1
  ) installed
  WHERE (native.partition_no,native.transaction_id)=(target.route/16,target.tx)
    AND native.xmin=pg_current_xact_id()::xid
    AND i.home<>native.partition_no AND i.route/16=i.home
    AND head.operation='assert' AND head.relation AND head.recorded_transaction_id=holder.recorded_transaction_id
    AND (head.statement_id,head.property)=(i.statement,i.property)
    AND (SELECT (c.epoch,c.position)=(i.epoch,i.pos) FROM semantic.erasure_source_commit c
         WHERE (c.partition_no,c.transaction_id)=(i.home,holder.recorded_transaction_id))
    AND (SELECT r.revision FROM semantic.revision r WHERE (r.route,r.subject_id)=(i.route,i.holder)
         ORDER BY r.revision DESC LIMIT 1)=1
    AND (SELECT d.target FROM semantic.redirect d WHERE (d.route,d.subject_id)=(i.route,i.holder)
         ORDER BY d.sequence DESC LIMIT 1) IS NULL
    AND (SELECT g.ready AND g.pending_job IS NULL AND bridge.job_id IS NULL
         FROM semantic.identity_epoch_group g LEFT JOIN semantic.identity_epoch_prearm_bridge bridge
           ON (bridge.partition_no,bridge.generation)=(g.partition_no,g.generation)
         WHERE (g.partition_no,g.terminal)=(i.home,i.holder))
  ON CONFLICT DO NOTHING
  RETURNING partition_no,origin_epoch,origin_position
)
SELECT r.partition_no,coalesce((
  SELECT p.position=r.origin_position-1 AND (p.epoch=r.origin_epoch OR (p.epoch IS NULL AND r.origin_epoch=1))
  FROM core.consumer_checkpoint p
  WHERE (p.partition_no,p.consumer)=(r.partition_no,'semantic_subject_page_publication')
),false) AS dependency_ready
FROM received r;
