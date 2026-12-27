/* semantic.native-keyed:24:37 */
-- Reopen an already verified page for the original Subject publication.
-- Each endpoint is a keyed seek, including on a frequently edited Subject.
WITH home AS MATERIALIZED (
  SELECT a.position,a.owner_epoch,a.transaction_id,a.native_xid,s.route,s.subject_id,s.current_release,
    p.partition_no,w.source_position AS covered
  FROM semantic.public_filter_repair_advance a
  JOIN core.partition p ON p.partition_no=a.partition_no
  JOIN semantic.subject s ON (s.route,s.subject_id)=(a.route,a.subject_id)
  JOIN semantic.public_filter_privacy_head h ON h.partition_no=a.partition_no
  JOIN semantic.public_filter_privacy_subject b ON (b.partition_no,b.subject_id)=(a.partition_no,a.subject_id)
  JOIN search.identity_writer w
    ON (w.partition_no,w.physical_target,w.original_id)=(p.partition_no,:physical_target::text,s.subject_id)
  WHERE a.partition_no=:partition_no::integer AND a.bootstrap=:bootstrap::uuid
    AND a.execution=:execution::text AND a.step=:step::uuid
    AND a.route=:route::integer AND a.subject_id=:subject_id::uuid AND s.subject_id=:terminal::uuid
    AND a.transaction_id IS NOT NULL AND a.native_xid IS NOT NULL
    AND p.epoch=a.owner_epoch AND p.write_state='active' AND a.position<=:source_position::bigint
    AND s.security_revision::text=:security_revision::text AND s.current_release=:current_release::text
    AND s.visibility='visible' AND NOT s.projection_pending
    AND NOT EXISTS (SELECT FROM semantic.redirect r WHERE (r.route,r.subject_id)=(s.route,s.subject_id))
    AND h.owner_epoch=p.epoch AND NOT h.population_fenced
    AND b.route=s.route AND b.owner_epoch=p.epoch AND b.position<=h.position
    AND NOT EXISTS (SELECT FROM semantic.public_filter_privacy_pending d WHERE d.partition_no=p.partition_no AND d.live)
    AND w.incarnation=:incarnation::text AND w.owner_epoch=p.epoch AND w.closed_job IS NULL
    AND w.writer_token IS NULL AND w.dispatch_state='settled' AND w.repair_receipt IS NOT NULL
    AND w.source_position<w.settled_position AND w.visible_position=w.settled_position
    AND w.visible_transaction_id=w.settled_transaction_id AND w.visible_position<=p.position
), edits AS MATERIALIZED (
  SELECT later.is_latest,later.revision,edit.position
  FROM home h
  CROSS JOIN LATERAL (
    (SELECT false AS is_latest,r.revision,r.recorded_transaction_id,r.release,r.kind
     FROM semantic.revision r WHERE (r.route,r.subject_id,r.revision)=(h.route,h.subject_id,:revision::integer+1)
     LIMIT 1)
    UNION ALL
    (SELECT true AS is_latest,r.revision,r.recorded_transaction_id,r.release,r.kind
     FROM semantic.revision r WHERE (r.route,r.subject_id)=(h.route,h.subject_id)
     ORDER BY r.revision DESC LIMIT 1)
  ) later
  CROSS JOIN LATERAL (
    -- Seek the exact transaction before filtering by position. A position
    -- interval can contain arbitrarily many unrelated writes in this home.
    SELECT b.position,b.epoch FROM editorial.write_basis b
    WHERE (b.partition_no,b.transaction_id)=(h.partition_no,later.recorded_transaction_id) LIMIT 1
  ) edit
  CROSS JOIN LATERAL (
    SELECT o.event_count FROM core.outbox o
    WHERE (o.partition_no,o.position,o.event_seq)=(h.partition_no,edit.position,0)
      AND o.epoch=h.owner_epoch LIMIT 1
  ) command
  CROSS JOIN LATERAL (
    -- Proposals and adoptions start with the revision. Decisions may
    -- prepend link events, then end with the verdict. Identity changes
    -- may append the two key notifications after their revision.
    SELECT 1 FROM (VALUES (0),(command.event_count-1),(command.event_count-2),(command.event_count-3)) slot(seq)
    CROSS JOIN LATERAL (
      SELECT 1 FROM core.outbox o
      WHERE (o.partition_no,o.position,o.event_seq)=(h.partition_no,edit.position,slot.seq)
        AND o.epoch=h.owner_epoch AND o.payload_state='present' AND o.event_count=command.event_count
        AND o.type='com.rezics.subject.revised.v1' AND o.subject=h.subject_id::text
        AND o.data->>'id'=o.subject AND o.data->>'kind'=later.kind
        AND o.data->'revision'=to_jsonb(later.revision) LIMIT 1
    ) revised
    WHERE slot.seq>=0 LIMIT 1
  ) evidence
  WHERE later.release=h.current_release AND edit.epoch=h.owner_epoch
    AND edit.position>:source_position::bigint AND edit.position<=h.covered
)
SELECT h.position::text,h.owner_epoch,h.transaction_id::text,h.native_xid::text
FROM home h
JOIN semantic.revision original
  ON (original.route,original.subject_id,original.revision)=(h.route,h.subject_id,:revision::integer)
CROSS JOIN LATERAL (
  SELECT b.position,b.epoch FROM editorial.write_basis b
  WHERE (b.partition_no,b.transaction_id)=(h.partition_no,original.recorded_transaction_id) LIMIT 1
) base
JOIN edits first_edit ON NOT first_edit.is_latest
JOIN edits last_edit ON last_edit.is_latest
WHERE original.release=h.current_release AND base.epoch=h.owner_epoch AND base.position<=:source_position::bigint
  AND (last_edit.revision=first_edit.revision OR last_edit.position>first_edit.position)
LIMIT 1;
