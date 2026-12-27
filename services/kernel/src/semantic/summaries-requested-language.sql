-- Ordinary public summaries with complete term dictionaries and explicit requested languages.
-- Correlation keeps the original-language subplan local to the addressed Subject.
WITH input AS NOT MATERIALIZED (
  SELECT :context_id::uuid AS context_id
)
SELECT s.subject_id::text AS id, s.type,
       COALESCE(labels.body, '{}'::jsonb) AS labels,
       CASE WHEN (labels.label_count <= 1 OR labels.body ?| :requested_language_keys::text[])
             AND (descriptions.term_count <= 1 OR
                  (descriptions.sources IS NULL AND descriptions.body ?| :requested_language_keys::text[]))
            THEN NULL::text
            ELSE (
              -- One fact_pkey range for the original-language slot, including its expansion marker.
              WITH language_slot AS MATERIALIZED (
                SELECT statement_id, body, operation, log_seq FROM semantic.fact
                WHERE route = requested.route AND subject_id = requested.id AND slot_id = requested.original
                  AND route >= requested.partition_no * 16 AND route < (requested.partition_no + 1) * 16
                ORDER BY log_seq DESC
              ), live AS (
                SELECT statement_id AS id, body, log_seq::bigint AS ordinal FROM (
                  SELECT DISTINCT ON (statement_id) statement_id, body, operation, log_seq
                  FROM language_slot
                  WHERE NOT EXISTS (SELECT 1 FROM language_slot WHERE operation = 'expand')
                  ORDER BY statement_id, log_seq DESC
                ) AS compact WHERE operation = 'assert'
                UNION ALL
                SELECT c.candidate_id, c.statement || jsonb_build_object('rank', selected.entry->>'rank'), selected.ordinal
                FROM LATERAL (
                  SELECT mode, selection FROM semantic.adoption
                  WHERE route = requested.route AND subject_id = requested.id AND slot_id = requested.original
                    AND context_id = input.context_id
                    AND route >= requested.partition_no * 16 AND route < (requested.partition_no + 1) * 16
                    AND EXISTS (SELECT 1 FROM language_slot WHERE operation = 'expand')
                  ORDER BY head DESC LIMIT 1
                ) AS adoption
                CROSS JOIN LATERAL jsonb_array_elements(adoption.selection) WITH ORDINALITY AS selected(entry, ordinal)
                JOIN LATERAL (
                  SELECT candidate_id, statement FROM semantic.candidate
                  WHERE route = requested.route AND subject_id = requested.id
                    AND candidate_id >= (selected.entry->>'candidate')::uuid
                    AND route >= requested.partition_no * 16 AND route < (requested.partition_no + 1) * 16
                  ORDER BY candidate_id LIMIT 1
                ) AS c ON c.candidate_id = (selected.entry->>'candidate')::uuid
                WHERE adoption.mode = 'replace'
              )
              SELECT body->'value'->>'content' AS language FROM live
              WHERE COALESCE(body->>'rank', 'normal') <> 'deprecated'
                AND body->'value'->>'type' = 'value' AND jsonb_typeof(body->'value'->'content') = 'string'
                AND NOT EXISTS (
                  SELECT 1 FROM semantic.hidden_candidate
                  WHERE route = requested.route AND subject_id = requested.id AND candidate_id = live.id
                    AND route >= requested.partition_no * 16 AND route < (requested.partition_no + 1) * 16
                  UNION ALL
                  SELECT 1 FROM semantic.record_lifecycle
                  WHERE route=requested.route AND subject_id=requested.id AND candidate_id=live.id
                    AND state IN ('deleted','purging','purged')
                    AND route >= requested.partition_no * 16 AND route < (requested.partition_no + 1) * 16
                  UNION ALL
                  SELECT 1 FROM semantic.retraction r
                  WHERE r.route = requested.route AND r.subject_id = requested.id AND r.candidate_id = live.id
                    AND r.route >= requested.partition_no * 16 AND r.route < (requested.partition_no + 1) * 16
                  UNION ALL
                  SELECT 1 FROM semantic.statement_disclosure d
                  WHERE d.route = requested.route AND d.subject_id = requested.id AND d.candidate_id = live.id
                    AND NOT d.disclosed
                    AND d.route >= requested.partition_no * 16 AND d.route < (requested.partition_no + 1) * 16
                )
              ORDER BY (body->>'rank' = 'preferred') DESC NULLS LAST, ordinal, id
              LIMIT 1
            )
       END AS original,
       COALESCE(descriptions.body, '{}'::jsonb) AS descriptions, descriptions.sources AS description_sources,
       COALESCE(choices.body, '[]'::jsonb) AS choices
FROM jsonb_to_recordset(:subjects::jsonb) AS requested(
  route integer, partition_no integer, id uuid, image uuid, gallery uuid, original uuid, publication_date uuid, representatives jsonb
)
CROSS JOIN input
JOIN LATERAL (
  SELECT subject_id, type FROM semantic.subject
  WHERE route = requested.route AND subject_id = requested.id AND visibility = 'visible'
    AND requested.route >= requested.partition_no * 16 AND requested.route < (requested.partition_no + 1) * 16
  LIMIT 1
) AS s ON true
LEFT JOIN LATERAL (
  SELECT jsonb_object_agg(label.language, label.body) AS body, count(*) AS label_count
  FROM semantic.current_label_fact AS label
  WHERE label.route = requested.route AND label.subject_id = requested.id
    AND label.route >= requested.partition_no * 16 AND label.route < (requested.partition_no + 1) * 16
) AS labels ON true
LEFT JOIN LATERAL (
  -- Keep a description's original revision support when a correction replaces its text.
  SELECT jsonb_object_agg(head.language, term.body) AS body,
         jsonb_object_agg(head.language, jsonb_build_object(
           'source', support.source->>'source', 'external_id', support.source->>'external_id',
           'field_group', support.source->>'field_group'
         )) FILTER (WHERE support.source->>'source' IS NOT NULL) AS sources, count(*) AS term_count
  FROM (
    SELECT slot_id, first_seq, language, support_transaction_id FROM semantic.term_head
    WHERE active AND kind = 'description'
      AND route = requested.route AND subject_id = requested.id
      AND route >= requested.partition_no * 16 AND route < (requested.partition_no + 1) * 16
    OFFSET 0
  ) AS head
  CROSS JOIN LATERAL (
    SELECT body FROM semantic.fact
    WHERE route = requested.route AND subject_id = requested.id AND slot_id = head.slot_id
      AND route >= requested.partition_no * 16 AND route < (requested.partition_no + 1) * 16
      AND log_seq >= head.first_seq AND kind = 'description' AND language = head.language AND operation = 'assert'
    ORDER BY log_seq DESC LIMIT 1
  ) AS term
  CROSS JOIN LATERAL (
    SELECT source FROM semantic.revision
    WHERE route = requested.route AND subject_id = requested.id AND recorded_transaction_id = head.support_transaction_id
      AND route >= requested.partition_no * 16 AND route < (requested.partition_no + 1) * 16
    LIMIT 1
  ) AS support
) AS descriptions ON true
LEFT JOIN LATERAL (
  SELECT jsonb_agg(jsonb_build_object('property', slots.property, 'statement', live.body, 'id', live.id)
                   ORDER BY slots.property, live.ordinal, live.id) AS body
  FROM (
    SELECT 'schema:image'::text AS property, requested.image AS slot, 0 AS ordinal
    UNION ALL
    SELECT 'rezics:galleryImage', requested.gallery, 0 WHERE requested.gallery IS NOT NULL
    UNION ALL
    SELECT 'schema:datePublished', requested.publication_date, 0
    WHERE requested.publication_date IS NOT NULL AND s.type = ANY(:publication_date_types::text[])
    UNION ALL
    SELECT 'rezics:representativeEdition', representatives.slot_id, representatives.ordinal
    FROM jsonb_to_recordset(requested.representatives) AS representatives(slot_id uuid, ordinal integer)
    UNION ALL
    SELECT 'rezics:representativeEdition', ordered.slot_id,
           row_number() OVER (ORDER BY ordered.order_key, ordered.target_subject_id, ordered.statement_id)::integer
    FROM (
      SELECT slot_id, order_key, target_subject_id, statement_id
      FROM semantic.outbound_link
      WHERE requested.representatives IS NULL
        AND route = requested.route AND subject_id = requested.id
        AND context_id = input.context_id AND property = 'rezics:representativeEdition'
        AND filter_value = '00000000-0000-0000-0000-000000000000'::uuid AND present
        AND route >= requested.partition_no * 16 AND route < (requested.partition_no + 1) * 16
      ORDER BY order_key, target_subject_id, statement_id
      LIMIT 12
    ) AS ordered
  ) AS slots(property, slot, ordinal)
  CROSS JOIN LATERAL (
    -- Image and date slots are descriptive statements, including their expansion markers.
    -- Keep the separately addressed edition relation on its original slot index.
    (
      SELECT operation FROM semantic.fact
      WHERE slots.property IN ('schema:image', 'rezics:galleryImage', 'schema:datePublished') AND kind = 'statement' AND NOT relation
        AND route = requested.route AND subject_id = requested.id AND slot_id = slots.slot
        AND requested.route >= requested.partition_no * 16 AND requested.route < (requested.partition_no + 1) * 16
      ORDER BY log_seq DESC LIMIT 1
    )
    UNION ALL
    (
      SELECT operation FROM semantic.fact
      WHERE slots.property = 'rezics:representativeEdition'
        AND route = requested.route AND subject_id = requested.id AND slot_id = slots.slot
        AND requested.route >= requested.partition_no * 16 AND requested.route < (requested.partition_no + 1) * 16
      ORDER BY log_seq DESC LIMIT 1
    )
  ) AS head
  CROSS JOIN LATERAL (
    SELECT compact.statement_id AS id, compact.body, compact.log_seq AS ordinal
    FROM (
      SELECT DISTINCT ON (statement_id) statement_id, body, log_seq, operation
      FROM semantic.fact
      WHERE route = requested.route AND subject_id = requested.id AND slot_id = slots.slot
        AND route >= requested.partition_no * 16 AND route < (requested.partition_no + 1) * 16
        AND head.operation <> 'expand'
      ORDER BY statement_id, log_seq DESC
    ) AS compact
    WHERE compact.operation = 'assert'
    UNION ALL
    SELECT c.candidate_id, c.statement || jsonb_build_object('rank', selected.entry->>'rank'),
           selected.ordinal::integer
    FROM LATERAL (
      SELECT mode, selection FROM semantic.adoption
      WHERE route = requested.route AND subject_id = requested.id AND slot_id = slots.slot
        AND context_id = input.context_id AND head.operation = 'expand'
        AND route >= requested.partition_no * 16 AND route < (requested.partition_no + 1) * 16
      ORDER BY head DESC LIMIT 1
    ) AS adoption
    CROSS JOIN LATERAL jsonb_array_elements(adoption.selection) WITH ORDINALITY AS selected(entry, ordinal)
    JOIN LATERAL (
      SELECT candidate_id, statement FROM semantic.candidate
      WHERE route = requested.route AND subject_id = requested.id
        AND candidate_id >= (selected.entry->>'candidate')::uuid
        AND route >= requested.partition_no * 16 AND route < (requested.partition_no + 1) * 16
      ORDER BY candidate_id LIMIT 1
    ) AS c ON c.candidate_id = (selected.entry->>'candidate')::uuid
    WHERE adoption.mode = 'replace'
  ) AS live
  WHERE COALESCE(live.body->>'rank', 'normal') <> 'deprecated'
    AND NOT EXISTS (
      SELECT 1 FROM semantic.hidden_candidate
      WHERE route = requested.route AND subject_id = requested.id AND candidate_id = live.id
        AND route >= requested.partition_no * 16 AND route < (requested.partition_no + 1) * 16
      UNION ALL
      SELECT 1 FROM semantic.record_lifecycle
      WHERE route=requested.route AND subject_id=requested.id AND candidate_id=live.id
        AND state IN ('deleted','purging','purged')
        AND route >= requested.partition_no * 16 AND route < (requested.partition_no + 1) * 16
      UNION ALL
      SELECT 1 FROM semantic.retraction r
      WHERE r.route = requested.route AND r.subject_id = requested.id AND r.candidate_id = live.id
        AND r.route >= requested.partition_no * 16 AND r.route < (requested.partition_no + 1) * 16
      UNION ALL
      SELECT 1 FROM semantic.statement_disclosure d
      WHERE d.route = requested.route AND d.subject_id = requested.id AND d.candidate_id = live.id
        AND NOT d.disclosed
        AND d.route >= requested.partition_no * 16 AND d.route < (requested.partition_no + 1) * 16
    )
  ) AS choices ON true;
