WITH keys AS MATERIALIZED (
  SELECT DISTINCT * FROM jsonb_to_recordset(:keys::jsonb) AS key(route integer, erasure_key bigint)
), requested AS NOT MATERIALIZED (
  SELECT :source_subject::uuid AS source_subject, :candidate::uuid AS candidate,
    :inbound::boolean AS inbound
), removed_outward AS (
  DELETE FROM semantic.outbound_link AS link USING keys, requested
  WHERE NOT requested.inbound AND (link.erasure_key, link.route) = (keys.erasure_key, keys.route)
    AND (link.subject_id, link.statement_id) = (requested.source_subject, requested.candidate)
  RETURNING link.route, link.subject_id, link.context_id, link.property, link.filter_value, link.present, link.relation
), removed_inward AS (
  DELETE FROM semantic.inbound_link AS link USING keys, requested
  WHERE requested.inbound AND (link.erasure_key, link.route) = (keys.erasure_key, keys.route)
    AND (link.source_subject_id, link.statement_id) = (requested.source_subject, requested.candidate)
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
