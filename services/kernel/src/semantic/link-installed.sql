-- A positive page can cross a completed rename before the other mirror
-- commits. Probe only the still-live incarnation at each exact address.
WITH p AS MATERIALIZED (
  SELECT * FROM jsonb_to_recordset(:points::jsonb) AS point(
    idx integer, hr integer, holder uuid, tr integer, target uuid, context uuid,
    property text, statement uuid, filter uuid, revision integer, security bigint, suppressed boolean
  )
), copies AS MATERIALIZED (
  SELECT p.idx, 'inbound'::text AS side, l.outbound_order, l.order_key,
         l.source_type, l.source_key_revision, NULL::text AS target_type, NULL::integer AS target_revision,
         NULL::text AS slot_id, NULL::text AS target_order_key, NULL::text AS external, NULL::text AS value
  FROM p
  JOIN LATERAL (
    SELECT outbound_order, order_key, source_type, source_key_revision
    FROM semantic.inbound_link
    WHERE route=p.tr AND subject_id=p.target AND source_subject_id=p.holder
      AND context_id=p.context AND property=p.property AND statement_id=p.statement AND filter_value=p.filter
      AND present AND suppressed=p.suppressed AND (source_revision,source_security_revision)=(p.revision,p.security)
      AND outbound_order IS DISTINCT FROM 'date'
    LIMIT 1
  ) l ON true
  UNION ALL
  SELECT p.idx, 'outbound', l.outbound_order, l.source_order_key, l.source_type,
         l.source_key_revision, l.target_type, l.target_revision,
         l.slot_id::text, l.order_key, l.external, l.value
  FROM p
  JOIN LATERAL (
    SELECT outbound_order, source_order_key, source_type, source_key_revision, target_type, target_revision, slot_id, order_key, external, value
    FROM semantic.outbound_link
    WHERE route=p.hr AND subject_id=p.holder AND target_subject_id=p.target
      AND context_id=p.context AND property=p.property AND statement_id=p.statement AND filter_value=p.filter
      AND present AND relation AND suppressed=p.suppressed
      AND (source_revision,source_security_revision)=(p.revision,p.security)
      AND outbound_order IS DISTINCT FROM 'date'
    LIMIT 1
  ) l ON true
), heads AS MATERIALIZED (
  SELECT endpoint.*, latest.revision
  FROM (SELECT hr AS route, holder AS id FROM p UNION SELECT tr, target FROM p WHERE tr IS NOT NULL) endpoint
  JOIN LATERAL (
    SELECT revision FROM semantic.revision
    WHERE route=endpoint.route AND subject_id=endpoint.id ORDER BY revision DESC LIMIT 1
  ) latest ON true
)
SELECT c.*, h.revision > c.source_key_revision AS holder_stale, t.revision > c.target_revision AS target_stale,
       v.recheck IS TRUE AS recheck_search
FROM copies c JOIN p ON p.idx=c.idx
LEFT JOIN heads h ON h.route=p.hr AND h.id=p.holder
LEFT JOIN heads t ON t.route=p.tr AND t.id=p.target
-- An inverse installed after a visibility walk passed it owes a fresh
-- holder read. A security revision can move without a new name revision.
LEFT JOIN LATERAL (
  SELECT true AS recheck FROM semantic.subject
  WHERE route=p.tr AND subject_id=p.target AND security_revision > 0
    AND c.side='inbound' AND p.context='00000000-0000-8000-8000-000000000000'::uuid
    AND p.filter='00000000-0000-0000-0000-000000000000'::uuid
  LIMIT 1
) v ON true
WHERE h.revision > c.source_key_revision OR t.revision > c.target_revision OR v.recheck IS TRUE;
