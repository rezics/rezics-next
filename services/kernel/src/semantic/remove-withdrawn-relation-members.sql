WITH keys AS MATERIALIZED (
  SELECT DISTINCT * FROM jsonb_to_recordset(:keys::jsonb) AS key(
    route integer, subject_id uuid, context_id uuid, property text, inbound boolean,
    opposite_id uuid, statement_id uuid, filter_value uuid, slot_id uuid
  )
), outward_keys AS MATERIALIZED (
  SELECT member.tid, member.route FROM keys
  CROSS JOIN LATERAL (
    SELECT link.ctid AS tid, link.route FROM semantic.outbound_link AS link
    WHERE (link.route, link.subject_id, link.context_id, link.property, link.filter_value, link.statement_id) =
          (keys.route, keys.subject_id, keys.context_id, keys.property, keys.filter_value, keys.statement_id)
      AND (link.target_subject_id, link.slot_id) = (keys.opposite_id, keys.slot_id)
    LIMIT 100
  ) AS member
  WHERE NOT keys.inbound LIMIT 100
), inward_keys AS MATERIALIZED (
  SELECT member.tid, member.route FROM keys
  CROSS JOIN LATERAL (
    SELECT link.ctid AS tid, link.route FROM semantic.inbound_link AS link
    WHERE (link.route, link.subject_id, link.context_id, link.property, link.source_subject_id, link.statement_id, link.filter_value) =
          (keys.route, keys.subject_id, keys.context_id, keys.property, keys.opposite_id, keys.statement_id, keys.filter_value)
    LIMIT 1
  ) AS member
  WHERE keys.inbound LIMIT 100
), removed_outward AS (
  DELETE FROM semantic.outbound_link AS link USING outward_keys
  WHERE link.route = outward_keys.route AND link.ctid = outward_keys.tid
  RETURNING link.route, link.subject_id, link.context_id, link.property, link.filter_value, link.present, link.relation
), removed_inward AS (
  DELETE FROM semantic.inbound_link AS link USING inward_keys
  WHERE link.route = inward_keys.route AND link.ctid = inward_keys.tid
  RETURNING link.route, link.subject_id, link.context_id, link.property, link.filter_value, link.present
), outward_delta AS (
  SELECT route, subject_id, property, filter_value, count(*) AS removed
  FROM removed_outward WHERE present AND relation AND context_id = '00000000-0000-8000-8000-000000000000'::uuid
  GROUP BY route, subject_id, property, filter_value
), inward_delta AS (
  SELECT route, subject_id, property, filter_value, count(*) AS removed
  FROM removed_inward WHERE present AND context_id = '00000000-0000-8000-8000-000000000000'::uuid
  GROUP BY route, subject_id, property, filter_value
), counted_outward AS (
  UPDATE semantic.outbound_link_count AS total SET value = total.value - outward_delta.removed
  FROM outward_delta WHERE (total.route, total.subject_id, total.property, total.filter_value) =
    (outward_delta.route, outward_delta.subject_id, outward_delta.property, outward_delta.filter_value)
), counted_inward AS (
  UPDATE semantic.inbound_link_count AS total SET value = total.value - inward_delta.removed
  FROM inward_delta WHERE (total.route, total.subject_id, total.property, total.filter_value) =
    (inward_delta.route, inward_delta.subject_id, inward_delta.property, inward_delta.filter_value)
)
SELECT ((SELECT count(*) FROM removed_outward) + (SELECT count(*) FROM removed_inward))::integer AS removed;
