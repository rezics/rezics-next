-- Observe only present tuples. A tombstone or a missing tuple has the same membership.
WITH requested AS MATERIALIZED (
  SELECT key.*, (key.ordinality - 1)::integer AS address
  FROM ROWS FROM(jsonb_to_recordset(:keys::jsonb) AS (
    route integer, subject_id uuid, inbound boolean, property text, filter_value uuid,
    statement_id uuid, opposite_id uuid, slot_id uuid
  )) WITH ORDINALITY AS key
), scope AS (SELECT :context_id::uuid AS context_id), members AS (
  SELECT key.address, member.suppressed, member.source_revision, member.source_security_revision
  FROM requested key CROSS JOIN scope
  CROSS JOIN LATERAL (
    SELECT link.suppressed, link.source_revision, link.source_security_revision
    FROM semantic.inbound_link link
    WHERE (link.route, link.subject_id, link.context_id, link.property, link.source_subject_id, link.statement_id, link.filter_value) =
          (key.route, key.subject_id, scope.context_id, key.property, key.opposite_id, key.statement_id, key.filter_value)
      AND link.present
    LIMIT 1
  ) member
  WHERE key.inbound
  UNION ALL
  SELECT key.address, member.suppressed, member.source_revision, member.source_security_revision
  FROM requested key CROSS JOIN scope
  CROSS JOIN LATERAL (
    SELECT link.suppressed, link.source_revision, link.source_security_revision
    FROM semantic.outbound_link link
    WHERE (link.route, link.subject_id, link.context_id, link.property, link.filter_value, link.statement_id) =
          (key.route, key.subject_id, scope.context_id, key.property, key.filter_value, key.statement_id)
      AND (link.target_subject_id, link.slot_id) = (key.opposite_id, key.slot_id)
      AND link.present AND link.relation
    LIMIT 2
  ) member
  WHERE NOT key.inbound
)
SELECT address, suppressed, source_revision, source_security_revision::text
FROM members;
