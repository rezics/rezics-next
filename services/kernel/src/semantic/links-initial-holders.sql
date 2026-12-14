-- unbound: at most 32 exact source-home addresses. Only a single ordered
-- outbound page with its native receiver commit can release the inverse.
WITH requested AS (
  SELECT * FROM unnest($1::integer[], $2::integer[], $3::bigint[], $4::bigint[], $5::uuid[], $6::text[],
                       $7::integer[], $8::uuid[], $9::text[], $10::uuid[], $11::uuid[], $12::uuid[])
    AS i(partition_no, epoch, after_position, origin_position, envelope_id, outbound,
         route, holder, property, statement_id, target, slot_id)
)
SELECT i.partition_no, page.page_key IS NOT NULL AS prepared, link.order_key, link.target_type
FROM requested i
CROSS JOIN LATERAL (
  SELECT 1 FROM core.consumer_checkpoint c
  JOIN core.partition h USING(partition_no)
  WHERE (c.partition_no,h.epoch,c.position,c.consumer)=(i.partition_no,i.epoch,i.after_position,'semantic_links')
    AND (c.epoch=i.epoch OR (c.epoch IS NULL AND c.position=0 AND i.epoch=1))
    AND h.write_state='active' AND h.moved_to IS NULL AND h.position>=i.origin_position
  LIMIT 1
) current_cut
LEFT JOIN LATERAL (
  SELECT d.page_key, d.envelope_id, commit_proof.transaction_id
  FROM semantic.ordinary_link_delivery d
  LEFT JOIN semantic.erasure_source_commit commit_proof
    ON (commit_proof.partition_no,commit_proof.epoch,commit_proof.position,commit_proof.transaction_id)
     = (i.partition_no,d.receiver_epoch,d.receiver_position,d.receiver_transaction_id)
    AND d.receiver_partition=i.partition_no AND d.receiver_epoch=i.epoch
  WHERE (d.partition_no,d.origin_epoch,d.origin_position)=(i.partition_no,i.epoch,i.origin_position)
    AND d.page_key=i.outbound
  LIMIT 1
) page ON true
LEFT JOIN LATERAL (
  SELECT l.order_key, l.target_type FROM semantic.outbound_link l
  WHERE (l.route,l.subject_id,l.property,l.statement_id,l.target_subject_id,l.slot_id)
      = (i.route,i.holder,i.property,i.statement_id,i.target,i.slot_id)
    AND l.context_id='00000000-0000-8000-8000-000000000000' AND l.filter_value='00000000-0000-0000-0000-000000000000'
    AND l.relation AND l.present AND NOT l.suppressed AND l.outbound_order='name'
    AND (l.source_revision,l.source_security_revision)=(1,0) AND l.recorded_transaction_id=page.transaction_id
  LIMIT 1
) link ON page.transaction_id IS NOT NULL
WHERE (page.page_key IS NULL OR (page.envelope_id=i.envelope_id AND link.order_key IS NOT NULL))
  AND NOT EXISTS (
    SELECT FROM semantic.ordinary_link_delivery d
    WHERE (d.partition_no,d.origin_epoch,d.origin_position)=(i.partition_no,i.epoch,i.origin_position)
      AND d.page_key<>i.outbound
  );
